import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  CloudUpload,
  Edit3,
  FilePlus2,
  FileText,
  GraduationCap,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import ExamRunner from "../exams/pages/ExamRunner.jsx";
import { examsApi, facultyAssignmentsApi, paperSubmissionsApi, questionBankApi } from "../../api/exams.api";
import { coursesApi } from "../../api/courses.api";
import { subjectsApi } from "../../api/subjects.api";
import { usersApi } from "../../api/users.api";

const panel = {
  background: "#fff",
  border: "1px solid #e7eaf1",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 4px 18px #17255408",
};
const field = {
  width: "100%",
  padding: "11px 12px",
  border: "1px solid #d9deea",
  borderRadius: 9,
  marginTop: 6,
  marginBottom: 14,
  background: "#fff",
  fontSize: 14,
};
const btn = {
  border: 0,
  borderRadius: 9,
  padding: "10px 14px",
  fontWeight: 650,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

function Notice({ message, error }) {
  return message ? (
    <div
      style={{
        padding: 12,
        borderRadius: 10,
        marginBottom: 14,
        background: error ? "#fff1f2" : "#ecfdf5",
        color: error ? "#be123c" : "#047857",
      }}
    >
      {message}
    </div>
  ) : null;
}

function Heading({ eyebrow, title, description }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.3, color: "#64748b", marginBottom: 7 }}>
        {eyebrow}
      </div>
      <h2 style={{ margin: "0 0 7px", fontSize: 26, color: "#172554" }}>{title}</h2>
      <p style={{ margin: 0, color: "#64748b" }}>{description}</p>
    </div>
  );
}

export function FacultyAllocation() {
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [courses, setCourses] = useState([]);
  const [items, setItems] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState({
    teacher: "",
    subject: "",
    course: "",
    semester: "",
    section: "A",
    academicYear: "2026-27",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [u, s, c, a, w] = await Promise.all([
        usersApi.list({ limit: 100 }),
        subjectsApi.list({ limit: 200 }),
        coursesApi.list({ limit: 200 }),
        facultyAssignmentsApi.list({ includeInactive }),
        facultyAssignmentsApi.workload().catch(() => ({ teachers: [] })),
      ]);
      setTeachers((u?.items || []).filter((x) => x.role === "Teacher" && x.active !== false));
      setSubjects(Array.isArray(s) ? s : s?.items || []);
      setCourses(Array.isArray(c) ? c : c?.items || []);
      setItems(Array.isArray(a) ? a : []);
      setWorkload(Array.isArray(w) ? w : w?.teachers || []);
    } catch (e) {
      setMessage(e.message || "Could not load faculty/academic records.");
      setError(true);
    }
  }, [includeInactive]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (editingId) {
        await facultyAssignmentsApi.update(editingId, {
          teacher: form.teacher,
          section: form.section,
          academicYear: form.academicYear,
        });
        setMessage("Faculty allocation updated.");
      } else {
        await facultyAssignmentsApi.create({ ...form, semester: Number(form.semester) });
        setMessage(
          "Subject allocation saved. The teacher can now prepare papers only for assigned subjects."
        );
      }
      setError(false);
      setEditingId("");
      await load();
    } catch (e) {
      setMessage(e.message || "Allocation failed");
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(id) {
    try {
      await facultyAssignmentsApi.deactivate(id);
      setMessage("Allocation deactivated.");
      setError(false);
      await load();
    } catch (e) {
      setMessage(e.message || "Could not deactivate allocation");
      setError(true);
    }
  }

  return (
    <div>
      <Heading
        eyebrow="ADMIN · ACADEMIC GOVERNANCE"
        title="Faculty & subject allocation"
        description="Allocate each engineering subject to the responsible teacher by course, semester, section and academic year."
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 18 }}>
        <section style={panel}>
          <h3 style={{ marginTop: 0 }}>{editingId ? "Edit allocation" : "Create allocation"}</h3>
          <Notice message={message} error={error} />
          <form onSubmit={submit}>
            <label>Teacher</label>
            <select
              required
              style={field}
              value={form.teacher}
              onChange={(e) => setForm({ ...form, teacher: e.target.value })}
            >
              <option value="">Select faculty member</option>
              {teachers.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} · {t.department || "No dept"} ({t.email})
                </option>
              ))}
            </select>
            {!editingId && (
              <>
                <label>Course / programme</label>
                <select
                  required
                  style={field}
                  value={form.course}
                  onChange={(e) => setForm({ ...form, course: e.target.value, subject: "", semester: "" })}
                >
                  <option value="">Select course</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
                <label>Semester</label>
                <select
                  required
                  style={field}
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value, subject: "" })}
                >
                  <option value="">Select semester</option>
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1} semester
                    </option>
                  ))}
                </select>
                <label>Subject</label>
                <select
                  required
                  style={field}
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                >
                  <option value="">Select subject</option>
                  {subjects
                    .filter(
                      (s) =>
                        (!form.course || String(s.course?._id || s.course) === form.course) &&
                        (!form.semester || Number(s.semester) === Number(form.semester))
                    )
                    .map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                </select>
              </>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label>Section</label>
                <input
                  required
                  style={field}
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value.toUpperCase() })}
                />
              </div>
              <div>
                <label>Academic year</label>
                <input
                  required
                  style={field}
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={busy} style={{ ...btn, background: "#2448d8", color: "white" }}>
                <Plus size={16} />
                {busy ? "Saving…" : editingId ? "Save allocation" : "Assign subject"}
              </button>
              {editingId && (
                <button
                  type="button"
                  style={{ ...btn, background: "#f1f5f9", color: "#334155" }}
                  onClick={() => setEditingId("")}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section style={panel}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div style={{ background: "#eef2ff", color: "#3730a3", padding: 12, borderRadius: 12 }}>
              <GraduationCap />
            </div>
            <div>
              <h3 style={{ margin: 0 }}>Faculty Workload Summary</h3>
              <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>
                Active assignments & submitted papers per teacher
              </p>
            </div>
          </div>
          {workload.length === 0 ? (
            <p style={{ color: "#64748b", fontSize: 13 }}>No active workload recorded yet.</p>
          ) : (
            workload.map((w) => (
              <div
                key={w.teacher?._id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "10px 0",
                  borderBottom: "1px solid #edf0f6",
                  fontSize: 13,
                }}
              >
                <div>
                  <b>{w.teacher?.name}</b>
                  <div style={{ color: "#64748b", fontSize: 12 }}>{w.teacher?.department || "—"}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <b>{w.assignedSubjectsCount ?? w.activeAllocations ?? 0} subject(s)</b>
                  <div style={{ color: "#64748b", fontSize: 12 }}>
                    {w.papersSubmitted ?? w.submittedPapers ?? 0} paper(s)
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      </div>

      <section style={{ ...panel, marginTop: 18 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <h3 style={{ margin: 0 }}>Allocations ({items.length})</h3>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
            />
            Show inactive history
          </label>
        </div>
        {items.length ? (
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  {["Teacher", "Subject", "Course", "Sem / Sec", "Year", "Status", "Actions"].map((x) => (
                    <th
                      key={x}
                      style={{
                        textAlign: "left",
                        padding: 12,
                        color: "#64748b",
                        borderBottom: "1px solid #e8ebf2",
                      }}
                    >
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a._id}>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>
                      {a.teacher?.name || "—"}
                    </td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>
                      {a.subject?.name || "Subject"}
                    </td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>
                      {a.course?.name || a.subject?.course?.name || "—"}
                    </td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>
                      {a.semester} / {a.section}
                    </td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>{a.academicYear}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7" }}>
                      <span
                        style={{
                          padding: "4px 8px",
                          borderRadius: 12,
                          fontSize: 11,
                          fontWeight: 700,
                          background: a.active ? "#dcfce7" : "#f1f5f9",
                          color: a.active ? "#166534" : "#64748b",
                        }}
                      >
                        {a.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td style={{ padding: 12, borderBottom: "1px solid #f0f2f7", display: "flex", gap: 6 }}>
                      {a.active && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(a._id);
                              setForm({
                                teacher: a.teacher?._id || "",
                                subject: a.subject?._id || "",
                                course: a.course?._id || "",
                                semester: String(a.semester || ""),
                                section: a.section || "A",
                                academicYear: a.academicYear || "2026-27",
                              });
                            }}
                            style={{ ...btn, background: "#f1f5f9", color: "#334155", padding: 8 }}
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          <button
                            onClick={() => deactivate(a._id)}
                            style={{ ...btn, background: "#fff1f2", color: "#be123c", padding: 8 }}
                          >
                            <Trash2 size={14} /> Deactivate
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ color: "#64748b" }}>
            No allocations yet. Create courses and subjects in Academic Structure first.
          </p>
        )}
      </section>
    </div>
  );
}

export function PaperSubmission() {
  const [assignments, setAssignments] = useState([]);
  const [items, setItems] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);
  const [pickedIds, setPickedIds] = useState([]);
  const [editingPaperId, setEditingPaperId] = useState("");
  const [form, setForm] = useState({
    assignment: "",
    examTitle: "",
    examType: "Internal Assessment",
    durationMinutes: 60,
    maxMarks: 30,
    instructions: "",
    paperText: "",
    attachmentUrl: "",
    status: "Submitted",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, p, qb] = await Promise.all([
        facultyAssignmentsApi.list(),
        paperSubmissionsApi.list(),
        questionBankApi.list({ limit: 50 }).catch(() => ({ items: [] })),
      ]);
      const aList = Array.isArray(a) ? a : [];
      setAssignments(aList);
      setItems(Array.isArray(p) ? p : []);
      setBankQuestions(Array.isArray(qb) ? qb : qb?.items || []);
      setForm((f) => (!f.assignment && aList[0] ? { ...f, assignment: aList[0]._id } : f));
    } catch (e) {
      setMessage(e.message || "Could not load your assigned subjects.");
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const a = assignments.find((x) => x._id === form.assignment);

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

  async function submit(e) {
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
        if (!a) return;
        const payload = {
          subject: a.subject?._id || a.subject,
          course: a.course?._id || a.course,
          semester: a.semester,
          section: a.section,
          examTitle: form.examTitle,
          examType: form.examType,
          durationMinutes: Number(form.durationMinutes),
          maxMarks: Number(form.maxMarks),
          instructions: form.instructions,
          paperText: form.paperText,
          attachmentUrl: form.attachmentUrl,
          status: form.status,
        };
        await paperSubmissionsApi.create(payload);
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
      <Heading
        eyebrow="TEACHER · PAPER SETTING"
        title="Prepare & submit question paper"
        description="Create the exam paper for your allotted subject (from Question Bank or custom text) and send it to Admin/HOD for approval."
      />
      <Notice message={message} error={error} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(280px,1fr) minmax(300px,1.1fr)", gap: 18 }}>
        <section style={panel}>
          <h3 style={{ marginTop: 0 }}>{editingPaperId ? "Revise & resubmit paper" : "Paper details"}</h3>
          <form onSubmit={submit}>
            {!editingPaperId && (
              <>
                <label>Assigned subject</label>
                <select
                  required
                  style={field}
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
              style={field}
              placeholder="e.g. 5th Semester IA-2"
              value={form.examTitle}
              onChange={(e) => setForm({ ...form, examTitle: e.target.value })}
            />
            <label>Exam type</label>
            <select
              style={field}
              value={form.examType}
              onChange={(e) => setForm({ ...form, examType: e.target.value })}
            >
              {[
                "Internal Assessment",
                "Mid-Semester",
                "End-Semester",
                "Practical",
                "Supplementary",
                "Quiz",
              ].map((x) => (
                <option key={x}>{x}</option>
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
                  style={field}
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
                  style={field}
                  value={form.maxMarks}
                  onChange={(e) => setForm({ ...form, maxMarks: e.target.value })}
                />
              </div>
            </div>
            <label>Instructions for students</label>
            <textarea
              style={{ ...field, minHeight: 80 }}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder="Answer all questions; use diagrams where required…"
            />
            <label>Paper document URL (optional)</label>
            <input
              type="url"
              style={field}
              value={form.attachmentUrl}
              onChange={(e) => setForm({ ...form, attachmentUrl: e.target.value })}
              placeholder="https://secure-storage/your-paper.pdf"
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button style={{ ...btn, background: "#2448d8", color: "white" }}>
                <CloudUpload size={16} />
                {editingPaperId ? "Resubmit Revised Paper" : "Send to examination cell"}
              </button>
              {editingPaperId && (
                <button
                  type="button"
                  style={{ ...btn, background: "#f1f5f9", color: "#334155" }}
                  onClick={() => setEditingPaperId("")}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section style={panel}>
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
                  ...btn,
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
              ...field,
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

      <section style={{ ...panel, marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>Submission tracker</h3>
        {items.length ? (
          items.map((x) => (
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
                  background:
                    x.status === "Approved"
                      ? "#dcfce7"
                      : x.status === "Changes Requested"
                        ? "#fff7ed"
                        : "#eef2ff",
                  color:
                    x.status === "Approved"
                      ? "#166534"
                      : x.status === "Changes Requested"
                        ? "#c2410c"
                        : "#3730a3",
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
                    ...btn,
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
          ))
        ) : (
          <p style={{ color: "#64748b" }}>Your submitted papers and approval status will appear here.</p>
        )}
      </section>
    </div>
  );
}

export function TabletExam(props) {
  return <ExamRunner {...props} />;
}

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

  async function previewEligible(x) {
    try {
      const res = await examsApi.eligibleStudentsPreview({
        department: x.course?.department?.name || "",
        course: x.course?.name || "",
        semester: x.semester,
        section: x.section,
      });
      setEligiblePreview((p) => ({ ...p, [x._id]: res }));
    } catch (e) {
      setMessage(e.message || "Could not preview eligible students");
      setError(true);
    }
  }

  async function scheduleExam(x) {
    try {
      if (!schedule[x._id]) {
        setMessage("Choose an exam date and time first.");
        setError(true);
        return;
      }
      const res = await examsApi.fromApprovedPaper(x._id, {
        scheduledAt: schedule[x._id],
        autoAssignEligible: autoAssign[x._id] !== false,
      });
      setMessage(
        `Scheduled exam "${res.title}" (${res.assignedStudents?.length || 0} student(s) allocated).`
      );
      setError(false);
      setScheduled((s) => ({ ...s, [x._id]: true }));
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
      <Heading
        eyebrow="ADMIN / HOD · EXAMINATION CELL"
        title="Question paper approval"
        description="Review department-scoped teacher-submitted papers, request revisions with reasons, or approve and schedule examinations with student auto-allocation."
      />
      <Notice message={message} error={error} />
      {items.length ? (
        items.map((x) => (
          <section key={x._id} style={{ ...panel, marginBottom: 14 }}>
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
                    style={{ ...field, maxWidth: 250, margin: 0 }}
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
                    style={{ ...btn, background: "#eef2ff", color: "#3730a3", padding: "8px 12px" }}
                  >
                    <Users size={14} /> Preview Eligible
                  </button>
                  <button
                    type="button"
                    onClick={() => scheduleExam(x)}
                    style={{ ...btn, background: "#2448d8", color: "white" }}
                  >
                    <CheckCircle2 size={15} /> Schedule Approved Paper
                  </button>
                </div>
                {eligiblePreview[x._id] && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "#475569" }}>
                    Matched <b>{eligiblePreview[x._id].count}</b> active student(s) in cohort
                    {eligiblePreview[x._id].students?.length
                      ? `: ${eligiblePreview[x._id].students
                          .slice(0, 5)
                          .map((s) => s.name)
                          .join(", ")}${eligiblePreview[x._id].count > 5 ? "…" : ""}`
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
              style={{ ...field, minHeight: 65, marginTop: 12 }}
              placeholder="Review notes (required when requesting changes or rejecting)"
              value={note[x._id] || ""}
              onChange={(e) => setNote({ ...note, [x._id]: e.target.value })}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[
                ["Under Review", "#eef2ff", "#3730a3"],
                ["Changes Requested", "#fff7ed", "#c2410c"],
                ["Rejected", "#fff1f2", "#be123c"],
                ["Approved", "#dcfce7", "#166534"],
              ].map(([s, bg, color]) => (
                <button key={s} onClick={() => review(x._id, s)} style={{ ...btn, background: bg, color }}>
                  {s}
                </button>
              ))}
              <button
                type="button"
                onClick={load}
                style={{ ...btn, background: "#f8fafc", color: "#475569" }}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </section>
        ))
      ) : (
        <section style={panel}>
          <p style={{ color: "#64748b" }}>No teacher papers have been submitted for your scope yet.</p>
        </section>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FilePlus2,
  Filter,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { questionBankApi } from "../../../api/exams.api";
import { subjectsApi } from "../../../api/subjects.api";

const QUESTION_TYPES = ["DESCRIPTIVE", "SHORT_ANSWER", "MCQ", "MULTI_SELECT", "PROGRAMMING", "MATHEMATICAL"];
const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"];

const blankQuestion = {
  subject: "",
  subjectRef: "",
  semester: "",
  examType: "Semester",
  unit: "",
  topic: "",
  type: "DESCRIPTIVE",
  difficulty: "MEDIUM",
  marks: 10,
  prompt: "",
  instructions: "",
  optionsText: "",
  correctOptionIndex: 0,
};

export default function QuestionBank() {
  const [questions, setQuestions] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [filters, setFilters] = useState({ subject: "", difficulty: "", type: "", examType: "", unit: "" });
  const [form, setForm] = useState(blankQuestion);
  const [editingId, setEditingId] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [paperTitle, setPaperTitle] = useState("Compiled Question Paper");
  const [paperPreview, setPaperPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [qRes, sRes] = await Promise.all([
        questionBankApi.list({ limit: 100, ...filters }),
        subjectsApi.list().catch(() => []),
      ]);
      setQuestions(Array.isArray(qRes) ? qRes : qRes?.items || []);
      const sList = Array.isArray(sRes) ? sRes : sRes?.items || [];
      setSubjects(sList);
      setForm((p) => {
        if (p.subjectRef || !sList.length) return p;
        return {
          ...p,
          subjectRef: sList[0]._id,
          subject: sList[0].name,
          semester: String(sList[0].semester || ""),
        };
      });
    } catch (err) {
      setError(err.message || "Could not load question bank.");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubjectPick = (subjectRef) => {
    const found = subjects.find((s) => s._id === subjectRef);
    setForm((p) => ({
      ...p,
      subjectRef,
      subject: found ? found.name : p.subject,
      semester: found?.semester ? String(found.semester) : p.semester,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const options =
        form.type === "MCQ"
          ? form.optionsText
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
          : form.type === "TRUE_FALSE"
            ? ["True", "False"]
            : [];

      const payload = {
        subject: form.subject.trim(),
        subjectRef: form.subjectRef || undefined,
        semester: form.semester ? Number(form.semester) : undefined,
        examType: form.examType,
        unit: form.unit.trim(),
        topic: form.topic.trim(),
        type: form.type,
        difficulty: form.difficulty,
        marks: Number(form.marks || 10),
        prompt: form.prompt.trim(),
        instructions: form.instructions.trim(),
        options,
      };

      if (editingId) {
        await questionBankApi.update(editingId, payload);
        setMessage("Question updated (version incremented).");
      } else {
        await questionBankApi.create(payload);
        setMessage("Question added to reusable bank.");
      }
      setEditingId("");
      setForm((p) => ({
        ...blankQuestion,
        subjectRef: p.subjectRef,
        subject: p.subject,
        semester: p.semester,
      }));
      await load();
    } catch (err) {
      setError(err.message || "Could not save question.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setMessage("");
    setError("");
    try {
      await questionBankApi.remove(id);
      setMessage("Question removed.");
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await load();
    } catch (err) {
      setError(err.message || "Could not delete question.");
    }
  };

  const handleBuildPaper = async () => {
    if (!selectedIds.length) {
      setError("Select one or more questions using checkboxes first.");
      return;
    }
    setError("");
    try {
      const res = await questionBankApi.buildPaper({ title: paperTitle, questionIds: selectedIds });
      setPaperPreview(res);
      setMessage(`Compiled paper with ${res.questionCount} question(s) · ${res.totalMarks} marks.`);
    } catch (err) {
      setError(err.message || "Could not build paper preview.");
    }
  };

  if (loading) return <LoadingState label="Loading institutional question bank…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="ACADEMIC REPOSITORY · QUESTION BANK"
        title="Question bank & paper builder"
        description="Author, version, tag and filter institutional questions by subject, semester, unit and difficulty, or assemble structured question papers."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {message && (
        <div className="success-message" role="status" style={{ marginBottom: 14 }}>
          <CheckCircle2 size={16} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Bank Questions"
          value={questions.length}
          detail="Reusable + exam-linked"
          icon={<ClipboardList size={18} />}
        />
        <StatCard
          label="Descriptive / Math"
          value={
            questions.filter((q) => ["DESCRIPTIVE", "MATHEMATICAL", "PROGRAMMING"].includes(q.type)).length
          }
          detail="Long-form & technical"
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Objective (MCQ/TF)"
          value={questions.filter((q) => ["MCQ", "TRUE_FALSE"].includes(q.type)).length}
          detail="Auto-gradable items"
          icon={<CheckCircle2 size={18} />}
        />
        <StatCard
          label="Selected for Paper"
          value={selectedIds.length}
          detail="Checked for assembly"
          icon={<FilePlus2 size={18} />}
        />
      </div>

      <div className="people-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>{editingId ? "Edit Question" : "Create Bank Question"}</h2>
              <p>Tag questions with subject, semester, unit, exam type, difficulty and marks.</p>
            </div>
          </div>
          <form className="people-form" onSubmit={handleSave}>
            <label>
              Linked Subject
              <select value={form.subjectRef} onChange={(e) => handleSubjectPick(e.target.value)}>
                <option value="">Custom / Free Subject Name</option>
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.code} · {s.name} (Sem {s.semester})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject Label
              <input
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="e.g. Database Management Systems"
                required
              />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label>
                Question Type
                <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}>
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Difficulty
                <select
                  value={form.difficulty}
                  onChange={(e) => setForm((p) => ({ ...p, difficulty: e.target.value }))}
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label>
                Semester
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={form.semester}
                  onChange={(e) => setForm((p) => ({ ...p, semester: e.target.value }))}
                />
              </label>
              <label>
                Exam Type
                <select
                  value={form.examType}
                  onChange={(e) => setForm((p) => ({ ...p, examType: e.target.value }))}
                >
                  {["Internal", "Midterm", "Semester", "Practical", "Backlog"].map((et) => (
                    <option key={et} value={et}>
                      {et}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Marks
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={form.marks}
                  onChange={(e) => setForm((p) => ({ ...p, marks: e.target.value }))}
                  required
                />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label>
                Unit / Module
                <input
                  value={form.unit}
                  onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                  placeholder="Unit 2"
                />
              </label>
              <label>
                Topic
                <input
                  value={form.topic}
                  onChange={(e) => setForm((p) => ({ ...p, topic: e.target.value }))}
                  placeholder="B+ Trees & Indexing"
                />
              </label>
            </div>
            <label>
              Question Prompt
              <textarea
                rows={4}
                value={form.prompt}
                onChange={(e) => setForm((p) => ({ ...p, prompt: e.target.value }))}
                placeholder="Write the full question prompt…"
                required
                style={{ width: "100%", border: "1px solid #dfe5ef", borderRadius: 9, padding: 10 }}
              />
            </label>
            {form.type === "MCQ" && (
              <label>
                MCQ Options (one per line)
                <textarea
                  rows={4}
                  value={form.optionsText}
                  onChange={(e) => setForm((p) => ({ ...p, optionsText: e.target.value }))}
                  placeholder={"Option A\nOption B\nOption C\nOption D"}
                  style={{ width: "100%", border: "1px solid #dfe5ef", borderRadius: 9, padding: 10 }}
                />
              </label>
            )}
            <label>
              Rubric / Instructions (optional)
              <input
                value={form.instructions}
                onChange={(e) => setForm((p) => ({ ...p, instructions: e.target.value }))}
                placeholder="Draw labeled diagrams where applicable"
              />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="primary" disabled={saving}>
                <Plus size={15} /> {editingId ? "Update Question" : "Save to Bank"}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditingId("");
                    setForm(blankQuestion);
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="panel">
          <div className="panel-heading" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <h2>Question Bank Repository</h2>
              <p>Filter questions and select items to compile a structured question paper.</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                value={paperTitle}
                onChange={(e) => setPaperTitle(e.target.value)}
                placeholder="Paper title"
                style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "7px 10px", fontSize: 12 }}
              />
              <button type="button" className="primary small-button" onClick={handleBuildPaper}>
                <FilePlus2 size={14} /> Build Paper ({selectedIds.length})
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
            <Filter size={14} color="#64748b" />
            <input
              placeholder="Filter subject…"
              value={filters.subject}
              onChange={(e) => setFilters((p) => ({ ...p, subject: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            />
            <select
              value={filters.type}
              onChange={(e) => setFilters((p) => ({ ...p, type: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            >
              <option value="">All Types</option>
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={filters.difficulty}
              onChange={(e) => setFilters((p) => ({ ...p, difficulty: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            >
              <option value="">All Difficulties</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {questions.length === 0 ? (
            <EmptyState
              title="No matching questions"
              description="Create bank questions on the left or relax filters."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>PICK</th>
                    <th>QUESTION</th>
                    <th>TAGGING</th>
                    <th>MARKS / VER</th>
                    <th>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q) => {
                    const checked = selectedIds.includes(q._id);
                    return (
                      <tr key={q._id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, q._id] : prev.filter((id) => id !== q._id)
                              )
                            }
                          />
                        </td>
                        <td style={{ whiteSpace: "normal", minWidth: 220 }}>
                          <b>{q.prompt}</b>
                          <div>
                            <small>
                              {q.subject || q.subjectRef?.name || "General"}
                              {q.unit ? ` · ${q.unit}` : ""}
                            </small>
                          </div>
                        </td>
                        <td>
                          <span className="status blue-status">{q.type}</span>{" "}
                          <span className="status gray-status">{q.difficulty}</span>
                        </td>
                        <td>
                          <b>{q.marks ?? q.maxMarks} m</b>
                          <div>
                            <small>v{q.version || 1}</small>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              className="secondary small-button"
                              onClick={() => {
                                setEditingId(q._id);
                                setForm({
                                  subject: q.subject || "",
                                  subjectRef: q.subjectRef?._id || "",
                                  semester: q.semester ? String(q.semester) : "",
                                  examType: q.examType || "Semester",
                                  unit: q.unit || "",
                                  topic: q.topic || "",
                                  type: q.type || "DESCRIPTIVE",
                                  difficulty: q.difficulty || "MEDIUM",
                                  marks: q.marks || q.maxMarks || 10,
                                  prompt: q.prompt || "",
                                  instructions: q.instructions || "",
                                  optionsText: (q.options || []).join("\n"),
                                  correctOptionIndex: q.correctOptionIndex || 0,
                                });
                              }}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              className="secondary small-button"
                              onClick={() => handleDelete(q._id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {paperPreview && (
            <div
              style={{
                marginTop: 16,
                padding: 14,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 8,
                }}
              >
                <strong>
                  Compiled Preview: {paperPreview.title} ({paperPreview.totalMarks} marks)
                </strong>
                <button
                  type="button"
                  className="secondary small-button"
                  onClick={() => setPaperPreview(null)}
                >
                  Close
                </button>
              </div>
              <pre style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "inherit", fontSize: 12 }}>
                {paperPreview.compiledPaperText}
              </pre>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

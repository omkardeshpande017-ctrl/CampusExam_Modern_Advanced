import React, { useState } from "react";
import { ArrowUpRight } from "lucide-react";

export default function CreateExamModal({ open, onClose, onSubmit }) {
  const [examName, setExamName] = useState("");
  const [subject, setSubject] = useState("");
  const [department, setDepartment] = useState("");
  const [course, setCourse] = useState("");
  const [semester, setSemester] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const ok = await onSubmit({
        title: examName,
        subject,
        department: department || undefined,
        course: course || undefined,
        semester: semester ? Number(semester) : undefined,
        scheduledAt: date,
        durationMinutes: 60,
        status: "Scheduled",
        autoAssignEligible: true,
      });
      if (ok) {
        setExamName("");
        setSubject("");
        setDepartment("");
        setCourse("");
        setSemester("");
        setDate("");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">EXAM MANAGEMENT</div>
            <h2>Create examination</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close modal">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <label>Examination title</label>
          <input
            value={examName}
            onChange={(e) => setExamName(e.target.value)}
            placeholder="e.g. Semester III — DBMS"
            required
          />
          <label>Subject</label>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Database Management Systems"
            required
          />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label>Department (optional)</label>
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Computer Science"
              />
            </div>
            <div>
              <label>Semester (optional)</label>
              <input
                type="number"
                min={1}
                max={12}
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="3"
              />
            </div>
          </div>
          <label>Course (optional)</label>
          <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="B.Tech CS" />
          <label>Scheduled date and time</label>
          <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />

          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create exam"} <ArrowUpRight size={16} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import { Edit3, GraduationCap, Plus, Trash2 } from "lucide-react";
import { facultyAssignmentsApi } from "../../../api/exams.api";
import { coursesApi } from "../../../api/courses.api";
import { subjectsApi } from "../../../api/subjects.api";
import { usersApi } from "../../../api/users.api";
import {
  WorkflowHeading,
  WorkflowNotice,
  buttonStyle,
  fieldStyle,
  panelStyle,
} from "./EngineeringShared.jsx";

const INITIAL_FORM = {
  teacher: "",
  subject: "",
  course: "",
  semester: "",
  section: "A",
  academicYear: "2026-27",
};

/**
 * Admin view to allocate subjects to teachers and review faculty workload.
 */
export function FacultyAllocation() {
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [courses, setCourses] = useState([]);
  const [items, setItems] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [usersRes, subjectsRes, coursesRes, allocationsRes, workloadRes] = await Promise.all([
        usersApi.list({ limit: 100 }),
        subjectsApi.list({ limit: 200 }),
        coursesApi.list({ limit: 200 }),
        facultyAssignmentsApi.list({ includeInactive }),
        facultyAssignmentsApi.workload().catch(() => ({ teachers: [] })),
      ]);
      setTeachers((usersRes?.items || []).filter((x) => x.role === "Teacher" && x.active !== false));
      setSubjects(Array.isArray(subjectsRes) ? subjectsRes : subjectsRes?.items || []);
      setCourses(Array.isArray(coursesRes) ? coursesRes : coursesRes?.items || []);
      setItems(Array.isArray(allocationsRes) ? allocationsRes : []);
      setWorkload(Array.isArray(workloadRes) ? workloadRes : workloadRes?.teachers || []);
    } catch (e) {
      setMessage(e.message || "Could not load faculty/academic records.");
      setError(true);
    }
  }, [includeInactive]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(e) {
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

  async function handleDeactivate(id) {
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

  const filteredSubjects = subjects.filter(
    (s) =>
      (!form.course || String(s.course?._id || s.course) === form.course) &&
      (!form.semester || Number(s.semester) === Number(form.semester))
  );

  return (
    <div>
      <WorkflowHeading
        eyebrow="ADMIN · ACADEMIC GOVERNANCE"
        title="Faculty & subject allocation"
        description="Allocate each engineering subject to the responsible teacher by course, semester, section and academic year."
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 18 }}>
        <section style={panelStyle}>
          <h3 style={{ marginTop: 0 }}>{editingId ? "Edit allocation" : "Create allocation"}</h3>
          <WorkflowNotice message={message} error={error} />
          <form onSubmit={handleSubmit}>
            <label>Teacher</label>
            <select
              required
              style={fieldStyle}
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
                  style={fieldStyle}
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
                  style={fieldStyle}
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
                  style={fieldStyle}
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                >
                  <option value="">Select subject</option>
                  {filteredSubjects.map((s) => (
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
                  style={fieldStyle}
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value.toUpperCase() })}
                />
              </div>
              <div>
                <label>Academic year</label>
                <input
                  required
                  style={fieldStyle}
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={busy} style={{ ...buttonStyle, background: "#2448d8", color: "white" }}>
                <Plus size={16} />
                {busy ? "Saving…" : editingId ? "Save allocation" : "Assign subject"}
              </button>
              {editingId && (
                <button
                  type="button"
                  style={{ ...buttonStyle, background: "#f1f5f9", color: "#334155" }}
                  onClick={() => setEditingId("")}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section style={panelStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div style={{ background: "#eef2ff", color: "#3730a3", padding: 12, borderRadius: 12 }}>
              <GraduationCap />
            </div>
            <div>
              <h3 style={{ margin: 0 }}>Faculty Workload Summary</h3>
              <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>
                Active assignments &amp; submitted papers per teacher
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

      <section style={{ ...panelStyle, marginTop: 18 }}>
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
                            style={{ ...buttonStyle, background: "#f1f5f9", color: "#334155", padding: 8 }}
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          <button
                            onClick={() => handleDeactivate(a._id)}
                            style={{ ...buttonStyle, background: "#fff1f2", color: "#be123c", padding: 8 }}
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

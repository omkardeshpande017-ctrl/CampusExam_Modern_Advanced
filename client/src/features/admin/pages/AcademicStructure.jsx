import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
} from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { departmentsApi } from "../../../api/departments.api";
import { coursesApi } from "../../../api/courses.api";
import { subjectsApi } from "../../../api/subjects.api";
import { usersApi } from "../../../api/users.api";

const EXAM_TYPE_OPTIONS = ["Internal", "Midterm", "Semester", "Practical", "Backlog"];

export default function AcademicStructure() {
  const [tab, setTab] = useState("departments");
  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [hodCandidates, setHodCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Department form state
  const [editingDeptId, setEditingDeptId] = useState("");
  const [deptForm, setDeptForm] = useState({ name: "", code: "", hod: "", active: true });

  // Course form state
  const [editingCourseId, setEditingCourseId] = useState("");
  const [courseForm, setCourseForm] = useState({
    name: "",
    code: "",
    department: "",
    degreeType: "UG",
    durationSemesters: 6,
    sectionsText: "A, B",
    active: true,
  });

  // Subject form state
  const [editingSubjectId, setEditingSubjectId] = useState("");
  const [subjectForm, setSubjectForm] = useState({
    name: "",
    code: "",
    course: "",
    semester: 1,
    credits: 4,
    maxMarks: 100,
    examTypes: ["Midterm", "Semester"],
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [d, c, s, u] = await Promise.all([
        departmentsApi.list(),
        coursesApi.list(),
        subjectsApi.list(),
        usersApi.list({ limit: 100 }).catch(() => ({ items: [] })),
      ]);
      const depts = Array.isArray(d) ? d : d?.items || [];
      const crses = Array.isArray(c) ? c : c?.items || [];
      const subjs = Array.isArray(s) ? s : s?.items || [];
      const users = u?.items || [];
      setDepartments(depts);
      setCourses(crses);
      setSubjects(subjs);
      setHodCandidates(users.filter((usr) => ["HOD", "Teacher", "Admin"].includes(usr.role) && usr.active));
      setCourseForm((prev) => ({ ...prev, department: prev.department || depts[0]?._id || "" }));
      setSubjectForm((prev) => ({ ...prev, course: prev.course || crses[0]?._id || "" }));
    } catch (err) {
      setError(err.message || "Could not load academic structure.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveDepartment = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const payload = {
        name: deptForm.name.trim(),
        code: deptForm.code.trim().toUpperCase(),
        hod: deptForm.hod || null,
        active: deptForm.active,
      };
      if (editingDeptId) {
        await departmentsApi.update(editingDeptId, payload);
        setMessage("Department updated.");
      } else {
        await departmentsApi.create(payload);
        setMessage("Department created.");
      }
      setEditingDeptId("");
      setDeptForm({ name: "", code: "", hod: "", active: true });
      await load();
    } catch (err) {
      setError(err.message || "Could not save department.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCourse = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const durationSemesters = Number(courseForm.durationSemesters || 6);
      const sectionNames = courseForm.sectionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const semesterConfigs = Array.from({ length: durationSemesters }, (_, i) => ({
        semester: i + 1,
        label: `Semester ${i + 1}`,
        active: true,
      }));
      const sectionConfigs = (sectionNames.length ? sectionNames : ["A"]).map((name) => ({
        name,
        capacity: 60,
        active: true,
      }));

      const payload = {
        name: courseForm.name.trim(),
        code: courseForm.code.trim().toUpperCase(),
        department: courseForm.department,
        degreeType: courseForm.degreeType,
        durationSemesters,
        semesterConfigs,
        sectionConfigs,
        active: courseForm.active,
      };

      if (editingCourseId) {
        await coursesApi.update(editingCourseId, payload);
        setMessage("Course & semester/section setup updated.");
      } else {
        await coursesApi.create(payload);
        setMessage("Course created with semester & section configuration.");
      }
      setEditingCourseId("");
      setCourseForm({
        name: "",
        code: "",
        department: departments[0]?._id || "",
        degreeType: "UG",
        durationSemesters: 6,
        sectionsText: "A, B",
        active: true,
      });
      await load();
    } catch (err) {
      setError(err.message || "Could not save course.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubject = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const payload = {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim().toUpperCase(),
        course: subjectForm.course,
        semester: Number(subjectForm.semester || 1),
        credits: Number(subjectForm.credits || 4),
        maxMarks: Number(subjectForm.maxMarks || 100),
        examTypes: subjectForm.examTypes.length ? subjectForm.examTypes : ["Semester"],
        active: subjectForm.active,
      };
      if (editingSubjectId) {
        await subjectsApi.update(editingSubjectId, payload);
        setMessage("Subject updated.");
      } else {
        await subjectsApi.create(payload);
        setMessage("Subject created.");
      }
      setEditingSubjectId("");
      setSubjectForm({
        name: "",
        code: "",
        course: courses[0]?._id || "",
        semester: 1,
        credits: 4,
        maxMarks: 100,
        examTypes: ["Midterm", "Semester"],
        active: true,
      });
      await load();
    } catch (err) {
      setError(err.message || "Could not save subject.");
    } finally {
      setSaving(false);
    }
  };

  const toggleExamType = (type) => {
    setSubjectForm((prev) => {
      const has = prev.examTypes.includes(type);
      return {
        ...prev,
        examTypes: has ? prev.examTypes.filter((t) => t !== type) : [...prev.examTypes, type],
      };
    });
  };

  if (loading) return <LoadingState label="Loading academic structure…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="INSTITUTIONAL ADMINISTRATION · ACADEMIC STRUCTURE"
        title="Departments, courses, semesters & subjects"
        description="Configure institutional academic hierarchy, assign Heads of Department, define course semesters and sections, and manage subjects."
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
          label="Departments"
          value={departments.length}
          detail={`${departments.filter((d) => d.active).length} active`}
          icon={<Building2 size={18} />}
        />
        <StatCard
          label="Courses / Programs"
          value={courses.length}
          detail="Degree programs"
          icon={<GraduationCap size={18} />}
        />
        <StatCard
          label="Subjects"
          value={subjects.length}
          detail="Curriculum subjects"
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Total Sections"
          value={courses.reduce((sum, c) => sum + (c.sectionConfigs?.length || 1), 0)}
          detail="Configured cohorts"
          icon={<Layers size={18} />}
        />
      </div>

      <div className="tab-row" style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {[
          ["departments", "Departments & HODs"],
          ["courses", "Courses, Semesters & Sections"],
          ["subjects", "Subjects & Exam Types"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? "primary" : "secondary"}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "departments" && (
        <div className="people-grid">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>{editingDeptId ? "Edit Department" : "Create Department"}</h2>
                <p>Department name, unique code, and Head of Department assignment.</p>
              </div>
            </div>
            <form className="people-form" onSubmit={handleSaveDepartment}>
              <label>
                Department Name
                <input
                  value={deptForm.name}
                  onChange={(e) => setDeptForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Computer Science"
                  required
                />
              </label>
              <label>
                Department Code
                <input
                  value={deptForm.code}
                  onChange={(e) => setDeptForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="e.g. CSE"
                  required
                />
              </label>
              <label>
                Head of Department (HOD)
                <select
                  value={deptForm.hod}
                  onChange={(e) => setDeptForm((p) => ({ ...p, hod: e.target.value }))}
                >
                  <option value="">Unassigned</option>
                  {hodCandidates.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name} ({u.role} · {u.department || "No dept"})
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  style={{ width: 16, minHeight: 16 }}
                  checked={deptForm.active}
                  onChange={(e) => setDeptForm((p) => ({ ...p, active: e.target.checked }))}
                />
                Active department
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="primary" disabled={saving}>
                  <Plus size={15} /> {editingDeptId ? "Update Department" : "Add Department"}
                </button>
                {editingDeptId && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditingDeptId("");
                      setDeptForm({ name: "", code: "", hod: "", active: true });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Departments Directory</h2>
                <p>{departments.length} department(s)</p>
              </div>
            </div>
            {departments.length === 0 ? (
              <EmptyState title="No departments yet" description="Create your first academic department." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>CODE</th>
                      <th>DEPARTMENT</th>
                      <th>HOD</th>
                      <th>STATUS</th>
                      <th>EDIT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {departments.map((d) => (
                      <tr key={d._id}>
                        <td>
                          <b>{d.code}</b>
                        </td>
                        <td>{d.name}</td>
                        <td>{d.hod?.name || "Unassigned"}</td>
                        <td>
                          <span className={`status ${d.active ? "green-status" : "gray-status"}`}>
                            {d.active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => {
                              setEditingDeptId(d._id);
                              setDeptForm({
                                name: d.name,
                                code: d.code,
                                hod: d.hod?._id || "",
                                active: d.active !== false,
                              });
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "courses" && (
        <div className="people-grid">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>{editingCourseId ? "Edit Course" : "Create Course"}</h2>
                <p>Link degree courses to departments with semester & section configs.</p>
              </div>
            </div>
            <form className="people-form" onSubmit={handleSaveCourse}>
              <label>
                Course / Program Name
                <input
                  value={courseForm.name}
                  onChange={(e) => setCourseForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. B.Tech Computer Science"
                  required
                />
              </label>
              <label>
                Course Code
                <input
                  value={courseForm.code}
                  onChange={(e) => setCourseForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="e.g. BTECH-CS"
                  required
                />
              </label>
              <label>
                Department
                <select
                  value={courseForm.department}
                  onChange={(e) => setCourseForm((p) => ({ ...p, department: e.target.value }))}
                  required
                >
                  <option value="">Select department…</option>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Degree Type
                  <select
                    value={courseForm.degreeType}
                    onChange={(e) => setCourseForm((p) => ({ ...p, degreeType: e.target.value }))}
                  >
                    {["UG", "PG", "Diploma", "PhD", "Certificate"].map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Semesters
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={courseForm.durationSemesters}
                    onChange={(e) => setCourseForm((p) => ({ ...p, durationSemesters: e.target.value }))}
                  />
                </label>
              </div>
              <label>
                Sections (comma-separated)
                <input
                  value={courseForm.sectionsText}
                  onChange={(e) => setCourseForm((p) => ({ ...p, sectionsText: e.target.value }))}
                  placeholder="A, B, C"
                />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="primary" disabled={saving || !departments.length}>
                  <Plus size={15} /> {editingCourseId ? "Update Course" : "Add Course"}
                </button>
                {editingCourseId && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditingCourseId("");
                      setCourseForm({
                        name: "",
                        code: "",
                        department: departments[0]?._id || "",
                        degreeType: "UG",
                        durationSemesters: 6,
                        sectionsText: "A, B",
                        active: true,
                      });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Courses & Cohorts</h2>
                <p>{courses.length} course(s)</p>
              </div>
            </div>
            {courses.length === 0 ? (
              <EmptyState
                title="No courses yet"
                description="Create a department first, then configure courses."
              />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>CODE</th>
                      <th>PROGRAM</th>
                      <th>DEPARTMENT</th>
                      <th>SEMESTERS & SECTIONS</th>
                      <th>EDIT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courses.map((c) => (
                      <tr key={c._id}>
                        <td>
                          <b>{c.code}</b>
                        </td>
                        <td>
                          {c.name}
                          <div>
                            <small>{c.degreeType || "UG"}</small>
                          </div>
                        </td>
                        <td>{c.department?.name || "—"}</td>
                        <td>
                          <div>{c.durationSemesters} Semesters</div>
                          <small>
                            Sections:{" "}
                            {(c.sectionConfigs || []).map((s) => s.name).join(", ") || "Default (A)"}
                          </small>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => {
                              setEditingCourseId(c._id);
                              setCourseForm({
                                name: c.name,
                                code: c.code,
                                department: c.department?._id || "",
                                degreeType: c.degreeType || "UG",
                                durationSemesters: c.durationSemesters || 6,
                                sectionsText:
                                  (c.sectionConfigs || []).map((s) => s.name).join(", ") || "A, B",
                                active: c.active !== false,
                              });
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "subjects" && (
        <div className="people-grid">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>{editingSubjectId ? "Edit Subject" : "Create Subject"}</h2>
                <p>Bind subjects to a course, semester, credits and examination types.</p>
              </div>
            </div>
            <form className="people-form" onSubmit={handleSaveSubject}>
              <label>
                Subject Name
                <input
                  value={subjectForm.name}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Operating Systems"
                  required
                />
              </label>
              <label>
                Subject Code
                <input
                  value={subjectForm.code}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="e.g. CS301"
                  required
                />
              </label>
              <label>
                Course
                <select
                  value={subjectForm.course}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, course: e.target.value }))}
                  required
                >
                  <option value="">Select course…</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <label>
                  Semester
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={subjectForm.semester}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, semester: e.target.value }))}
                  />
                </label>
                <label>
                  Credits
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={subjectForm.credits}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, credits: e.target.value }))}
                  />
                </label>
                <label>
                  Max Marks
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={subjectForm.maxMarks}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, maxMarks: e.target.value }))}
                  />
                </label>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Allowed Exam Types</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {EXAM_TYPE_OPTIONS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={
                        subjectForm.examTypes.includes(t) ? "primary small-button" : "secondary small-button"
                      }
                      onClick={() => toggleExamType(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="primary" disabled={saving || !courses.length}>
                  <Plus size={15} /> {editingSubjectId ? "Update Subject" : "Add Subject"}
                </button>
                {editingSubjectId && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditingSubjectId("");
                      setSubjectForm({
                        name: "",
                        code: "",
                        course: courses[0]?._id || "",
                        semester: 1,
                        credits: 4,
                        maxMarks: 100,
                        examTypes: ["Midterm", "Semester"],
                        active: true,
                      });
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Subjects Catalog</h2>
                <p>{subjects.length} subject(s)</p>
              </div>
            </div>
            {subjects.length === 0 ? (
              <EmptyState title="No subjects yet" description="Add subjects under a configured course." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>CODE</th>
                      <th>SUBJECT</th>
                      <th>COURSE · SEM</th>
                      <th>MAX MARKS</th>
                      <th>EDIT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subjects.map((s) => (
                      <tr key={s._id}>
                        <td>
                          <b>{s.code}</b>
                        </td>
                        <td>
                          {s.name}
                          <div>
                            <small>{(s.examTypes || []).join(", ") || "Semester"}</small>
                          </div>
                        </td>
                        <td>
                          {s.course?.name || "—"} · Sem {s.semester}
                        </td>
                        <td>
                          {s.maxMarks} ({s.credits} cr)
                        </td>
                        <td>
                          <button
                            type="button"
                            className="secondary small-button"
                            onClick={() => {
                              setEditingSubjectId(s._id);
                              setSubjectForm({
                                name: s.name,
                                code: s.code,
                                course: s.course?._id || "",
                                semester: s.semester || 1,
                                credits: s.credits || 4,
                                maxMarks: s.maxMarks || 100,
                                examTypes: s.examTypes?.length ? s.examTypes : ["Semester"],
                                active: s.active !== false,
                              });
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

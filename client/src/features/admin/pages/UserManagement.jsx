import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { usersApi } from "../../../api/users.api";
import { departmentsApi } from "../../../api/departments.api";
import { coursesApi } from "../../../api/courses.api";

const blankCreate = {
  name: "",
  email: "",
  role: "Student",
  department: "Computer Science",
  studentId: "",
  course: "",
  semester: "",
  section: "",
  password: "",
};

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [filters, setFilters] = useState({ search: "", role: "", department: "" });
  const [form, setForm] = useState(blankCreate);
  const [editUser, setEditUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [csvText, setCsvText] = useState("name,email,role,department,studentId,course,semester,section\n");
  const [csvPreview, setCsvPreview] = useState(null);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [people, pending, depts, crses] = await Promise.all([
        usersApi.list({ limit: 100, ...filters }),
        usersApi.registrationRequests(),
        departmentsApi.list().catch(() => []),
        coursesApi.list().catch(() => []),
      ]);
      setUsers(people?.items || []);
      setRequests(pending?.items || []);
      setDepartments(Array.isArray(depts) ? depts : depts?.items || []);
      setCourses(Array.isArray(crses) ? crses : crses?.items || []);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load user accounts.");
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  async function createUser(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const payload = {
        ...form,
        semester: form.semester ? Number(form.semester) : undefined,
      };
      const res = await usersApi.create(payload);
      setMessage(res.message || "Account created.");
      setForm(blankCreate);
      await load();
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editUser) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await usersApi.update(editUser._id, {
        name: editUser.name,
        email: editUser.email,
        role: editUser.role,
        department: editUser.department,
        studentId: editUser.studentId || "",
        course: editUser.course || "",
        semester: editUser.semester ? Number(editUser.semester) : undefined,
        section: editUser.section || "",
      });
      setMessage(`Updated user ${editUser.name}.`);
      setEditUser(null);
      await load();
    } catch (err) {
      setError(err.message || "Could not update user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetTarget) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await usersApi.resetPassword(resetTarget._id, resetPassword);
      setMessage(res.message || "Password reset.");
      setResetTarget(null);
      setResetPassword("");
    } catch (err) {
      setError(err.message || "Could not reset password.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewRequest(id, action) {
    setMessage("");
    setError("");
    try {
      const res = action === "approve" ? await usersApi.approveRequest(id) : await usersApi.rejectRequest(id);
      setMessage(res.message || `Request ${action}d.`);
      await load();
    } catch (err) {
      setError(err.message || `Could not ${action} request.`);
    }
  }

  async function toggleUser(user) {
    setMessage("");
    setError("");
    try {
      const res = await usersApi.setStatus(user._id, !user.active);
      setMessage(res.message || "Account status updated.");
      await load();
    } catch (err) {
      setError(err.message || "Could not update account.");
    }
  }

  async function runCsvImport(dryRun) {
    setBusy(true);
    setError("");
    try {
      const res = await usersApi.importCsv(csvText, dryRun);
      setCsvPreview(res);
      if (!dryRun) {
        setMessage(`CSV import complete: ${res.createdCount} user(s) created, ${res.errorCount} failed.`);
        await load();
      }
    } catch (err) {
      setError(err.message || "CSV import failed.");
    } finally {
      setBusy(false);
    }
  }

  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ""));
    reader.readAsText(file);
  };

  const counts = ["Admin", "HOD", "Teacher", "Student"].map((role) => ({
    role,
    count: users.filter((user) => user.role === role && user.active).length,
  }));

  return (
    <div className="people-page">
      <div className="metric-grid people-metrics">
        {counts.map(({ role, count }) => (
          <div className="metric-card" key={role}>
            <div className="metric-icon blue">
              <Users size={19} />
            </div>
            <div className="metric-label">
              Active {role}
              {role === "Teacher" || role === "Student" ? "s" : ""}
            </div>
            <div className="metric-value">{String(count).padStart(2, "0")}</div>
            <div className="metric-trend">
              <span className="trend-dot" />
              {role === "Admin"
                ? "Maximum 2 accounts"
                : role === "HOD"
                  ? "Department Heads"
                  : "Admin-managed"}
            </div>
          </div>
        ))}
      </div>

      {message && (
        <div className="success-message people-notice">
          <CheckCircle2 size={17} />
          {message}
        </div>
      )}
      {error && (
        <div className="error people-notice" role="alert">
          {error}
        </div>
      )}

      <div className="people-grid">
        <section className="panel people-create">
          <div className="panel-head">
            <div>
              <h3>
                <UserPlus size={18} /> Create user account
              </h3>
              <p>Create students, faculty, HODs or institutional admins with academic placement.</p>
            </div>
            <ShieldCheck size={21} />
          </div>
          <form onSubmit={createUser} className="people-form">
            <label>
              Full name
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label>
              Email address
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                maxLength={254}
                required
              />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label>
                Role
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option>Student</option>
                  <option>Teacher</option>
                  <option>HOD</option>
                  <option>Admin</option>
                </select>
              </label>
              <label>
                Department
                <input
                  list="ce-dept-list"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  maxLength={120}
                />
                <datalist id="ce-dept-list">
                  {departments.map((d) => (
                    <option key={d._id} value={d.name} />
                  ))}
                </datalist>
              </label>
            </div>

            {form.role === "Student" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Student ID / Roll No.
                  <input
                    value={form.studentId}
                    onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                    placeholder="e.g. CS2026001"
                  />
                </label>
                <label>
                  Course
                  <select value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })}>
                    <option value="">Unassigned</option>
                    {courses.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Semester
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={form.semester}
                    onChange={(e) => setForm({ ...form, semester: e.target.value })}
                    placeholder="1"
                  />
                </label>
                <label>
                  Section
                  <input
                    value={form.section}
                    onChange={(e) => setForm({ ...form, section: e.target.value })}
                    placeholder="A"
                  />
                </label>
              </div>
            )}

            <label>
              Initial password
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                minLength={10}
                maxLength={128}
                autoComplete="new-password"
                required
              />
              <small>10+ chars with uppercase, lowercase, number and symbol.</small>
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="primary" disabled={busy}>
                {busy ? "Saving…" : "Create account"}
              </button>
              <button type="button" className="secondary" onClick={() => setShowCsvModal(true)}>
                <Upload size={15} /> Bulk CSV Import
              </button>
            </div>
          </form>
        </section>

        <section className="panel people-requests">
          <div className="panel-head">
            <div>
              <h3>Pending registration requests</h3>
              <p>Verify and approve incoming institutional account requests.</p>
            </div>
            <button className="icon-button" onClick={load} title="Refresh requests">
              <RefreshCw size={16} />
            </button>
          </div>
          {requests.length ? (
            requests.map((request) => (
              <div className="people-request-row" key={request._id}>
                <div className="row-main">
                  <b>{request.name}</b>
                  <small>{request.email}</small>
                  <small>
                    {request.role} · {request.department || "No department"} ·{" "}
                    {new Date(request.createdAt).toLocaleDateString()}
                  </small>
                </div>
                <div className="request-actions">
                  <button className="approve-button" onClick={() => reviewRequest(request._id, "approve")}>
                    <CheckCircle2 size={16} /> Approve
                  </button>
                  <button className="reject-button" onClick={() => reviewRequest(request._id, "reject")}>
                    <XCircle size={16} /> Reject
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="empty">
              <span>
                <ShieldCheck size={20} />
              </span>
              No pending registration requests.
            </div>
          )}
        </section>
      </div>

      <section className="panel people-directory">
        <div className="panel-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h3>Institutional User Directory</h3>
            <p>{users.length} account(s) shown · filter, edit profiles, reset credentials or export CSV.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div className="search-input" style={{ maxWidth: 220, padding: "6px 10px" }}>
              <Search size={14} />
              <input
                placeholder="Search name, email, ID…"
                value={filters.search}
                onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
              />
            </div>
            <select
              value={filters.role}
              onChange={(e) => setFilters((p) => ({ ...p, role: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "7px 10px", fontSize: 12 }}
            >
              <option value="">All Roles</option>
              <option value="Admin">Admin</option>
              <option value="HOD">HOD</option>
              <option value="Teacher">Teacher</option>
              <option value="Student">Student</option>
            </select>
            <button
              type="button"
              className="secondary small-button"
              onClick={() => usersApi.downloadExportCsv()}
            >
              <Download size={14} /> Export CSV
            </button>
            <button type="button" className="icon-button" onClick={load} title="Refresh users">
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {users.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>USER</th>
                  <th>ROLE</th>
                  <th>DEPARTMENT & COHORT</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user._id}>
                    <td>
                      <div className="people-user">
                        <span className="avatar">{user.name?.[0] || "U"}</span>
                        <span>
                          <b>{user.name}</b>
                          <small>
                            {user.email}
                            {user.studentId ? ` · ID: ${user.studentId}` : ""}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>{user.role}</td>
                    <td>
                      <div>{user.department || "—"}</div>
                      {(user.course || user.semester || user.section) && (
                        <small>
                          {[
                            user.course?.name || (typeof user.course === "string" ? user.course : ""),
                            user.semester ? `Sem ${user.semester}` : "",
                            user.section ? `Sec ${user.section}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className={`status ${user.active ? "green-status" : "gray-status"}`}>
                        {user.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="secondary small-button"
                          onClick={() =>
                            setEditUser({ ...user, course: user.course?._id || user.course || "" })
                          }
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="secondary small-button"
                          onClick={() => {
                            setResetTarget(user);
                            setResetPassword("");
                          }}
                        >
                          <KeyRound size={13} /> Reset Pass
                        </button>
                        <button
                          type="button"
                          className="secondary small-button"
                          disabled={
                            user.role === "Admin" &&
                            user.active &&
                            users.filter((item) => item.role === "Admin" && item.active).length <= 1
                          }
                          onClick={() => toggleUser(user)}
                        >
                          {user.active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <span>
              <Users size={20} />
            </span>
            No accounts match the active filter.
          </div>
        )}
      </section>

      {editUser && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setEditUser(null)}>
          <section className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Edit User — {editUser.name}</h2>
            <form onSubmit={saveEdit} className="people-form" style={{ marginTop: 12 }}>
              <label>
                Full Name
                <input
                  value={editUser.name}
                  onChange={(e) => setEditUser({ ...editUser, name: e.target.value })}
                  required
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={editUser.email}
                  onChange={(e) => setEditUser({ ...editUser, email: e.target.value })}
                  required
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Role
                  <select
                    value={editUser.role}
                    onChange={(e) => setEditUser({ ...editUser, role: e.target.value })}
                  >
                    <option>Student</option>
                    <option>Teacher</option>
                    <option>HOD</option>
                    <option>Admin</option>
                  </select>
                </label>
                <label>
                  Department
                  <input
                    value={editUser.department || ""}
                    onChange={(e) => setEditUser({ ...editUser, department: e.target.value })}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Student ID
                  <input
                    value={editUser.studentId || ""}
                    onChange={(e) => setEditUser({ ...editUser, studentId: e.target.value })}
                  />
                </label>
                <label>
                  Course
                  <select
                    value={editUser.course || ""}
                    onChange={(e) => setEditUser({ ...editUser, course: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {courses.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Semester
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={editUser.semester || ""}
                    onChange={(e) => setEditUser({ ...editUser, semester: e.target.value })}
                  />
                </label>
                <label>
                  Section
                  <input
                    value={editUser.section || ""}
                    onChange={(e) => setEditUser({ ...editUser, section: e.target.value })}
                  />
                </label>
              </div>
              <div className="dialog-actions">
                <button type="button" className="button button-secondary" onClick={() => setEditUser(null)}>
                  Cancel
                </button>
                <button type="submit" className="button button-primary" disabled={busy}>
                  Save Changes
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {resetTarget && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setResetTarget(null)}>
          <section className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Reset Password — {resetTarget.name}</h2>
            <p>All existing active refresh sessions for this user will be invalidated.</p>
            <form onSubmit={handleResetPassword} className="people-form">
              <label>
                New Password
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  minLength={10}
                  required
                  placeholder="Min 10 chars (Aa1!)"
                />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setResetTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary" disabled={busy}>
                  Reset Password
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showCsvModal && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setShowCsvModal(false)}>
          <section
            className="dialog"
            style={{ width: "min(100%, 660px)" }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Bulk Student & Faculty CSV Import</h2>
            <p>
              Upload or paste CSV rows (`name,email,role,department,studentId,course,semester,section`). Run
              Preview first to inspect duplicates or errors.
            </p>
            <div style={{ marginBottom: 10 }}>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} />
            </div>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              style={{
                width: "100%",
                border: "1px solid #d0d5dd",
                borderRadius: 10,
                padding: 10,
                fontFamily: "monospace",
                fontSize: 12,
              }}
            />
            {csvPreview && (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12,
                }}
              >
                <strong>{csvPreview.dryRun ? "Dry-Run Preview" : "Import Result"}:</strong>{" "}
                {csvPreview.validCount} valid, {csvPreview.errorCount} error(s) out of {csvPreview.totalRows}{" "}
                rows.
                {csvPreview.errors?.length > 0 && (
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#b42318" }}>
                    {csvPreview.errors.slice(0, 6).map((er) => (
                      <li key={`${er.row}-${er.email}`}>
                        Row {er.row} ({er.email || "—"}): {er.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShowCsvModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => runCsvImport(true)}
              >
                Preview Dry-Run
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={busy}
                onClick={() => runCsvImport(false)}
              >
                Import Users
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

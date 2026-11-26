import React, { useEffect, useState } from "react";
import axios from "axios";
import { getStoredToken } from "../../api/http";
import {
  Activity,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
const panel = {
  background: "#fff",
  border: "1px solid #e7ebf3",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 4px 18px rgba(20,36,80,.035)",
};
const field = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  border: "1px solid #d9dfeb",
  borderRadius: 9,
  background: "#fff",
  margin: "6px 0 12px",
  font: "inherit",
};
const button = {
  border: 0,
  borderRadius: 9,
  padding: "10px 14px",
  background: "#2547d8",
  color: "white",
  fontWeight: 700,
  cursor: "pointer",
};
function Stat({ icon: Icon, label, value, tint = "#eef2ff" }) {
  return (
    <div style={{ ...panel, display: "flex", gap: 12, alignItems: "center" }}>
      <span
        style={{
          display: "grid",
          placeItems: "center",
          background: tint,
          width: 42,
          height: 42,
          borderRadius: 12,
        }}
      >
        <Icon size={19} />
      </span>
      <div>
        <div style={{ fontSize: 12, color: "#64748b" }}>{label}</div>
        <strong style={{ fontSize: 24 }}>{value ?? "—"}</strong>
      </div>
    </div>
  );
}
export default function OperationsCenter({ role }) {
  const [dashboard, setDashboard] = useState(null),
    [halls, setHalls] = useState([]),
    [assignments, setAssignments] = useState([]),
    [exams, setExams] = useState([]),
    [faculty, setFaculty] = useState([]),
    [message, setMessage] = useState(""),
    [error, setError] = useState(false),
    [readiness, setReadiness] = useState(null);
  const [hallForm, setHallForm] = useState({ code: "", name: "", building: "", capacity: 60 });
  const [allocation, setAllocation] = useState({
    examId: "",
    invigilatorId: "",
    hallId: "",
    candidateCount: 60,
    notes: "",
  });
  async function load() {
    try {
      const [d, h, i] = await Promise.all([
        api.get("/operations/dashboard"),
        api.get("/operations/halls"),
        api.get("/operations/invigilation"),
      ]);
      setDashboard(d.data);
      setHalls(h.data);
      setAssignments(i.data);
      if (["Admin", "HOD"].includes(role)) {
        const [e, f] = await Promise.all([api.get("/exams"), api.get("/operations/faculty")]);
        setExams(e.data);
        setFaculty(f.data);
      }
    } catch (e) {
      setError(true);
      setMessage(e.response?.data?.message || "Could not load examination operations.");
    }
  }
  useEffect(() => {
    api.defaults.headers.common.Authorization = `Bearer ${getStoredToken() || ""}`;
    load();
  }, []);
  async function createHall(e) {
    e.preventDefault();
    try {
      await api.post("/operations/halls", { ...hallForm, capacity: Number(hallForm.capacity) });
      setHallForm({ code: "", name: "", building: "", capacity: 60 });
      setError(false);
      setMessage("Exam hall created.");
      await load();
    } catch (e) {
      setError(true);
      setMessage(e.response?.data?.message || "Could not create hall.");
    }
  }
  async function assignInvigilator(e) {
    e.preventDefault();
    try {
      await api.post("/operations/invigilation", {
        ...allocation,
        candidateCount: Number(allocation.candidateCount),
      });
      setError(false);
      setMessage("Invigilation assignment saved. Room and staff overlaps were checked.");
      await load();
    } catch (e) {
      setError(true);
      setMessage(e.response?.data?.message || "Could not assign invigilator.");
    }
  }
  async function checkReadiness(id) {
    try {
      setReadiness((await api.get(`/operations/exam-readiness/${id}`)).data);
      setError(false);
      setMessage("Readiness checklist refreshed.");
    } catch (e) {
      setError(true);
      setMessage(e.response?.data?.message || "Could not check exam readiness.");
    }
  }
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div>
        <div style={{ color: "#5265c9", fontSize: 11, letterSpacing: 1.5, fontWeight: 800 }}>
          EXAMINATION CELL · OPERATIONS
        </div>
        <h2 style={{ margin: "6px 0" }}>Exam operations centre</h2>
        <p style={{ color: "#64748b", margin: 0 }}>
          Coordinate exam rooms, faculty supervision and readiness checks from one workspace.
        </p>
      </div>
      {message && (
        <div
          role="status"
          style={{
            padding: 12,
            borderRadius: 10,
            background: error ? "#fff1f2" : "#ecfdf5",
            color: error ? "#be123c" : "#047857",
          }}
        >
          {message}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 12 }}>
        <Stat icon={CalendarCheck} label="Examinations" value={dashboard?.metrics?.exams} />
        <Stat icon={Users} label="Active attempts" value={dashboard?.metrics?.attempts} />
        <Stat icon={Building2} label="Available halls" value={halls.filter((h) => h.active).length} />
        <Stat icon={ClipboardList} label="Pending papers" value={dashboard?.metrics?.pendingPapers} />
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,330px),1fr))",
          gap: 16,
        }}
      >
        {role === "Admin" && (
          <section style={panel}>
            <h3 style={{ marginTop: 0 }}>
              <Building2 size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
              Register exam hall
            </h3>
            <form onSubmit={createHall}>
              <label>Hall code</label>
              <input
                style={field}
                required
                value={hallForm.code}
                onChange={(e) => setHallForm({ ...hallForm, code: e.target.value })}
                placeholder="e.g. CSE-204"
              />
              <label>Hall name</label>
              <input
                style={field}
                required
                value={hallForm.name}
                onChange={(e) => setHallForm({ ...hallForm, name: e.target.value })}
                placeholder="Seminar Hall 2"
              />
              <label>Building</label>
              <input
                style={field}
                required
                value={hallForm.building}
                onChange={(e) => setHallForm({ ...hallForm, building: e.target.value })}
                placeholder="Engineering Block A"
              />
              <label>Seat capacity</label>
              <input
                style={field}
                type="number"
                min="1"
                max="5000"
                required
                value={hallForm.capacity}
                onChange={(e) => setHallForm({ ...hallForm, capacity: e.target.value })}
              />
              <button style={button}>Add exam hall</button>
            </form>
          </section>
        )}
        {["Admin", "HOD"].includes(role) && (
          <section style={panel}>
            <h3 style={{ marginTop: 0 }}>
              <ShieldCheck size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
              Assign invigilator
            </h3>
            <form onSubmit={assignInvigilator}>
              <label>Examination</label>
              <select
                style={field}
                required
                value={allocation.examId}
                onChange={(e) => setAllocation({ ...allocation, examId: e.target.value })}
              >
                <option value="">Select exam</option>
                {exams.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.title} · {new Date(x.scheduledAt).toLocaleString()}
                  </option>
                ))}
              </select>
              <label>Faculty member</label>
              <select
                style={field}
                required
                value={allocation.invigilatorId}
                onChange={(e) => setAllocation({ ...allocation, invigilatorId: e.target.value })}
              >
                <option value="">Select faculty</option>
                {faculty.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.name} · {x.role}
                  </option>
                ))}
              </select>
              <label>Exam hall</label>
              <select
                style={field}
                required
                value={allocation.hallId}
                onChange={(e) => setAllocation({ ...allocation, hallId: e.target.value })}
              >
                <option value="">Select hall</option>
                {halls
                  .filter((h) => h.active)
                  .map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.code} · {x.name} (capacity {x.capacity})
                    </option>
                  ))}
              </select>
              <label>Candidate count</label>
              <input
                style={field}
                type="number"
                min="1"
                required
                value={allocation.candidateCount}
                onChange={(e) => setAllocation({ ...allocation, candidateCount: e.target.value })}
              />
              <label>Notes (optional)</label>
              <input
                style={field}
                value={allocation.notes}
                onChange={(e) => setAllocation({ ...allocation, notes: e.target.value })}
                placeholder="Reporting instructions"
              />
              <button style={button}>Assign and validate</button>
            </form>
          </section>
        )}
      </div>
      <section style={panel}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h3 style={{ margin: 0 }}>Exam halls</h3>
            <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 13 }}>Capacity and active status</p>
          </div>
          <button style={{ ...button, background: "#eef2ff", color: "#3730a3" }} onClick={load}>
            <RefreshCw size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Refresh
          </button>
        </div>
        {halls.length ? (
          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr>
                  {["Code", "Hall", "Building", "Capacity", "Status"].map((x) => (
                    <th
                      key={x}
                      style={{
                        padding: 10,
                        borderBottom: "1px solid #e5e7eb",
                        color: "#64748b",
                        fontSize: 12,
                      }}
                    >
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {halls.map((h) => (
                  <tr key={h._id}>
                    {[h.code, h.name, h.building, h.capacity, h.active ? "Active" : "Inactive"].map(
                      (x, i) => (
                        <td key={i} style={{ padding: 10, borderBottom: "1px solid #f1f5f9" }}>
                          {x}
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ color: "#64748b" }}>
            No halls registered yet. Admin can add the college's examination rooms above.
          </p>
        )}
      </section>
      <section style={panel}>
        <h3 style={{ marginTop: 0 }}>Invigilation schedule</h3>
        {assignments.length ? (
          assignments.map((x) => (
            <div
              key={x._id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 0",
                borderBottom: "1px solid #edf0f6",
                flexWrap: "wrap",
              }}
            >
              <div>
                <b>{x.exam?.title || "Examination"}</b>
                <div style={{ color: "#64748b", fontSize: 13 }}>
                  {x.invigilator?.name} · {x.hall?.code} {x.hall?.name}
                </div>
                <div style={{ color: "#64748b", fontSize: 12 }}>
                  {new Date(x.startsAt).toLocaleString()} – {new Date(x.endsAt).toLocaleTimeString()} ·{" "}
                  {x.candidateCount} candidates
                </div>
              </div>
              <span style={{ color: x.status === "Released" ? "#be123c" : "#047857", fontWeight: 700 }}>
                {x.status}
              </span>
            </div>
          ))
        ) : (
          <p style={{ color: "#64748b" }}>No invigilation assignments yet.</p>
        )}
      </section>
      {["Admin", "HOD", "Teacher"].includes(role) && (
        <section style={panel}>
          <h3 style={{ marginTop: 0 }}>
            <Activity size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
            Exam readiness
          </h3>
          <p style={{ color: "#64748b", fontSize: 13 }}>
            Check approved paper, faculty allocation, question availability and invigilation before the exam
            starts.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {exams.map((x) => (
              <button
                key={x._id}
                style={{ ...button, background: "#eef2ff", color: "#3730a3" }}
                onClick={() => checkReadiness(x._id)}
              >
                {x.title}
              </button>
            ))}
          </div>
          {readiness && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 10,
                background: readiness.ready ? "#ecfdf5" : "#fff7ed",
              }}
            >
              <b>
                {readiness.title}: {readiness.ready ? "Ready" : "Needs attention"}
              </b>
              {readiness.checks.map((c) => (
                <div key={c.key} style={{ paddingTop: 8, color: c.passed ? "#047857" : "#b45309" }}>
                  <CheckCircle2 size={15} style={{ verticalAlign: "middle", marginRight: 7 }} />
                  {c.label}: {c.passed ? "Complete" : "Pending"}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

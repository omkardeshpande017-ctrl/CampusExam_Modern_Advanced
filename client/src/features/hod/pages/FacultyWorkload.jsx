import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, FileText, RefreshCw, Users } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { facultyAssignmentsApi } from "../../../api/exams.api";

export default function FacultyWorkload({ user }) {
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await facultyAssignmentsApi.workload();
      setTeachers(Array.isArray(res) ? res : res?.teachers || []);
    } catch (err) {
      setError(err.message || "Could not load faculty workload.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading department faculty workload…" />;

  const totalSubjects = teachers.reduce(
    (s, t) => s + (t.assignedSubjectsCount ?? t.activeAllocations ?? 0),
    0
  );
  const totalPapers = teachers.reduce((s, t) => s + (t.papersSubmitted ?? t.submittedPapers ?? 0), 0);

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`HOD GOVERNANCE · ${(user?.department || "DEPARTMENT").toUpperCase()}`}
        title="Department faculty workload & subject coverage"
        description="Inspect active subject allocations and question-paper submissions for faculty members in your department."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Assigned Faculty"
          value={teachers.length}
          detail="With active allocations"
          icon={<Users size={18} />}
        />
        <StatCard
          label="Active Subject Load"
          value={totalSubjects}
          detail="Semester sections assigned"
          icon={<BookOpen size={18} />}
        />
        <StatCard
          label="Papers Submitted"
          value={totalPapers}
          detail="Across faculty"
          icon={<FileText size={18} />}
        />
        <StatCard
          label="Avg Subjects / Faculty"
          value={teachers.length ? (totalSubjects / teachers.length).toFixed(1) : "0"}
          detail="Workload balance"
          icon={<Users size={18} />}
        />
      </div>

      <section className="panel">
        {teachers.length === 0 ? (
          <EmptyState
            title="No active faculty allocations"
            description="No faculty members are currently allocated subjects in this department."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>FACULTY MEMBER</th>
                  <th>DEPARTMENT</th>
                  <th>ACTIVE SUBJECTS</th>
                  <th>ALLOCATED COHORTS</th>
                  <th>PAPERS SUBMITTED</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((w) => (
                  <tr key={w.teacher?._id}>
                    <td>
                      <b>{w.teacher?.name || "Faculty"}</b>
                      <div>
                        <small>{w.teacher?.email || ""}</small>
                      </div>
                    </td>
                    <td>{w.teacher?.department || "—"}</td>
                    <td>
                      <b>{w.assignedSubjectsCount ?? w.activeAllocations ?? 0}</b>
                    </td>
                    <td style={{ whiteSpace: "normal", maxWidth: 320 }}>
                      {(w.subjects || w.allocations || []).map((al) => (
                        <span
                          key={al.id}
                          className="status blue-status"
                          style={{ marginRight: 5, marginBottom: 4 }}
                        >
                          {al.code || al.subject?.code || al.name || al.subject?.name} · Sem {al.semester}/
                          {al.section}
                        </span>
                      ))}
                    </td>
                    <td>{w.papersSubmitted ?? w.submittedPapers ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

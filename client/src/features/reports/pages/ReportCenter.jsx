import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, Filter, Printer, RefreshCw } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { reportsApi } from "../../../api/reports.api";
import { facultyAssignmentsApi } from "../../../api/exams.api";

export default function ReportCenter({ role = "Admin" }) {
  const [data, setData] = useState(null);
  const [facultyReport, setFacultyReport] = useState([]);
  const [filters, setFilters] = useState({
    department: "",
    course: "",
    semester: "",
    subject: "",
    from: "",
    to: "",
  });
  const [tab, setTab] = useState("exams");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [res, wl] = await Promise.all([
        reportsApi.institutional(filters),
        facultyAssignmentsApi.workload().catch(() => []),
      ]);
      setData(res);
      setFacultyReport(Array.isArray(wl) ? wl : wl?.teachers || []);
    } catch (err) {
      setError(err.message || "Could not load institutional reports.");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Compiling institutional examination reports…" />;

  const kpis = data?.kpis || {};
  const examReport = data?.examinations || [];
  const subjectResults = data?.results?.subjectPerformance || [];
  const deptStudents = data?.academic?.departmentStudents || [];
  const courseEnrollments = data?.academic?.courseEnrollment || [];

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow={`${role.toUpperCase()} ANALYTICS · REPORT CENTER`}
        title="Institutional examination & performance reports"
        description="Filter academic coverage, examination completion, result pass/average analytics, and faculty workload, or export official CSV summaries."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="secondary" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="secondary" onClick={() => window.print()}>
              <Printer size={15} /> Print Summary
            </button>
            <button type="button" className="primary" onClick={() => reportsApi.downloadResultsCsv(filters)}>
              <Download size={15} /> Export Results CSV
            </button>
          </div>
        }
      />

      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Total Exams"
          value={kpis.totalExams ?? 0}
          detail={`${kpis.scheduledExams ?? 0} upcoming/live`}
          icon={<BarChart3 size={18} />}
        />
        <StatCard
          label="Published Results"
          value={kpis.publishedResults ?? 0}
          detail={`${kpis.pendingEvaluations ?? 0} pending evals`}
          icon={<BarChart3 size={18} />}
        />
        <StatCard
          label="Average Percentage"
          value={`${kpis.averagePercentage ?? 0}%`}
          detail="Across published results"
          icon={<BarChart3 size={18} />}
        />
        <StatCard
          label="Pass Percentage"
          value={`${kpis.passPercentage ?? 0}%`}
          detail={`${kpis.pendingPaperApprovals ?? 0} pending papers`}
          icon={<BarChart3 size={18} />}
        />
      </div>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Filter size={15} color="#64748b" />
          {role === "Admin" && (
            <input
              placeholder="Department…"
              value={filters.department}
              onChange={(e) => setFilters((p) => ({ ...p, department: e.target.value }))}
              style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
            />
          )}
          <input
            placeholder="Course ID or filter…"
            value={filters.course}
            onChange={(e) => setFilters((p) => ({ ...p, course: e.target.value }))}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
          />
          <input
            type="number"
            min={1}
            max={12}
            placeholder="Sem"
            value={filters.semester}
            onChange={(e) => setFilters((p) => ({ ...p, semester: e.target.value }))}
            style={{
              border: "1px solid #d0d5dd",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 12,
              width: 72,
            }}
          />
          <input
            placeholder="Subject…"
            value={filters.subject}
            onChange={(e) => setFilters((p) => ({ ...p, subject: e.target.value }))}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
          />
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
          />
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "6px 10px", fontSize: 12 }}
          />
        </div>
      </section>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {[
          ["exams", "Examination Reports"],
          ["results", "Result & Pass Analytics"],
          ["academic", "Academic Reports"],
          ["faculty", "Faculty Activity Reports"],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={tab === k ? "primary" : "secondary"}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "exams" && (
        <section className="panel">
          {examReport.length === 0 ? (
            <EmptyState
              title="No examinations match filters"
              description="Widen filters to inspect examination turnout."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>EXAMINATION</th>
                    <th>DEPARTMENT / COHORT</th>
                    <th>SCHEDULED</th>
                    <th>ASSIGNED</th>
                    <th>STARTED</th>
                    <th>SUBMITTED</th>
                    <th>EVALUATED</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {examReport.map((ex) => (
                    <tr key={ex._id}>
                      <td>
                        <b>{ex.title}</b>
                        <div>
                          <small>{ex.subject}</small>
                        </div>
                      </td>
                      <td>
                        {ex.department || "—"} · {ex.course || ""} {ex.semester ? `Sem ${ex.semester}` : ""}
                      </td>
                      <td>{ex.scheduledAt ? new Date(ex.scheduledAt).toLocaleDateString() : "—"}</td>
                      <td>{ex.assignedCount}</td>
                      <td>{ex.startedCount}</td>
                      <td>{ex.submittedCount}</td>
                      <td>{ex.evaluatedCount}</td>
                      <td>
                        <span className="status blue-status">{ex.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "results" && (
        <section className="panel">
          {subjectResults.length === 0 ? (
            <EmptyState
              title="No published results yet"
              description="Publish evaluated results to generate subject-wise pass analytics."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SUBJECT</th>
                    <th>APPEARED</th>
                    <th>PASSED</th>
                    <th>PASS %</th>
                    <th>AVERAGE %</th>
                    <th>HIGHEST %</th>
                    <th>LOWEST %</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectResults.map((r) => (
                    <tr key={r.label}>
                      <td>
                        <b>{r.label}</b>
                      </td>
                      <td>{r.appeared}</td>
                      <td>{r.passed}</td>
                      <td>
                        <b>{r.passPct}%</b>
                      </td>
                      <td>{r.avgPct}%</td>
                      <td>{r.highestPct}%</td>
                      <td>{r.lowestPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "academic" && (
        <section className="panel">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div>
              <h3 style={{ marginTop: 0 }}>Department Student Headcount</h3>
              {deptStudents.length === 0 ? (
                <EmptyState
                  title="No department student enrollment"
                  description="Assign departments to student accounts."
                />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>DEPARTMENT</th>
                        <th>STUDENTS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deptStudents.map((d) => (
                        <tr key={d.department}>
                          <td>
                            <b>{d.department}</b>
                          </td>
                          <td>{d.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div>
              <h3 style={{ marginTop: 0 }}>Course Enrollment</h3>
              {courseEnrollments.length === 0 ? (
                <EmptyState
                  title="No courses configured"
                  description="Configure courses in Academic Structure."
                />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>CODE</th>
                        <th>COURSE</th>
                        <th>STUDENTS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courseEnrollments.map((c) => (
                        <tr key={c.code}>
                          <td>
                            <b>{c.code}</b>
                          </td>
                          <td>{c.course}</td>
                          <td>{c.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {tab === "faculty" && (
        <section className="panel">
          {facultyReport.length === 0 ? (
            <EmptyState
              title="No active faculty records"
              description="Create teacher accounts and assign subjects."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>FACULTY MEMBER</th>
                    <th>DEPARTMENT</th>
                    <th>ALLOCATED SUBJECTS</th>
                    <th>PAPERS SUBMITTED</th>
                    <th>APPROVED PAPERS</th>
                  </tr>
                </thead>
                <tbody>
                  {facultyReport.map((f) => (
                    <tr key={f.teacher?._id}>
                      <td>
                        <b>{f.teacher?.name}</b>
                        <div>
                          <small>{f.teacher?.email}</small>
                        </div>
                      </td>
                      <td>{f.teacher?.department || "—"}</td>
                      <td>{f.assignedSubjectsCount}</td>
                      <td>{f.papersSubmitted}</td>
                      <td>{f.papersApproved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  );
}

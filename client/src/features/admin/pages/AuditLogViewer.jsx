import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { operationsApi } from "../../../api/exams.api";

export default function AuditLogViewer() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ search: "", resourceType: "", action: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await operationsApi.audit({ page, limit: 25, ...filters });
      setItems(res?.items || []);
      setPages(res?.pages || 1);
      setTotal(res?.total || 0);
    } catch (err) {
      setError(err.message || "Could not load audit logs.");
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading institutional audit trail…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="SECURITY & GOVERNANCE · AUDIT LOGS"
        title="Institutional audit log viewer"
        description="Inspect verifiable records of user management, academic modifications, paper approvals, exam schedules, mark changes and result publications."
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

      <section className="panel" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div className="search-input" style={{ maxWidth: 260, padding: "7px 11px" }}>
            <Search size={14} />
            <input
              placeholder="Search actor, action, reason…"
              value={filters.search}
              onChange={(e) => {
                setPage(1);
                setFilters((p) => ({ ...p, search: e.target.value }));
              }}
            />
          </div>
          <select
            value={filters.resourceType}
            onChange={(e) => {
              setPage(1);
              setFilters((p) => ({ ...p, resourceType: e.target.value }));
            }}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "7px 10px", fontSize: 12 }}
          >
            <option value="">All Resource Types</option>
            {[
              "User",
              "Department",
              "Course",
              "Subject",
              "FacultyAssignment",
              "Question",
              "ExamPaperSubmission",
              "Exam",
              "Result",
              "RevaluationApplication",
              "Announcement",
            ].map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>
          <input
            placeholder="Filter action…"
            value={filters.action}
            onChange={(e) => {
              setPage(1);
              setFilters((p) => ({ ...p, action: e.target.value }));
            }}
            style={{ border: "1px solid #d0d5dd", borderRadius: 8, padding: "7px 10px", fontSize: 12 }}
          />
          <span style={{ marginLeft: "auto", fontSize: 12, color: "#64748b" }}>
            Total entries: <b>{total}</b>
          </span>
        </div>
      </section>

      <section className="panel">
        {items.length === 0 ? (
          <EmptyState
            title="No matching audit entries"
            description="Try clearing search filters."
            icon={<ShieldCheck size={28} />}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>TIMESTAMP</th>
                    <th>ACTOR</th>
                    <th>ACTION</th>
                    <th>RESOURCE</th>
                    <th>DETAILS / REASON</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((log) => (
                    <tr key={log._id}>
                      <td>{new Date(log.createdAt).toLocaleString()}</td>
                      <td>
                        <b>{log.actor?.name || "System"}</b>
                        <div>
                          <small>
                            {log.actor?.role || "—"}{" "}
                            {log.actor?.department ? `· ${log.actor.department}` : ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        <span className="status blue-status">{log.action}</span>
                      </td>
                      <td>
                        <b>{log.resourceType}</b>
                        {log.resourceId && (
                          <div>
                            <small>{String(log.resourceId).slice(-8)}</small>
                          </div>
                        )}
                      </td>
                      <td style={{ whiteSpace: "normal", maxWidth: 320 }}>
                        {log.reason || "Recorded state change"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span>
                Page {page} of {pages || 1}
              </span>
              <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </section>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { revaluationApi } from "../../../api/revaluation.api";

export default function RevaluationReviews() {
  const [apps, setApps] = useState([]);
  const [recMap, setRecMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await revaluationApi.applications();
      setApps(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || "Could not load assigned revaluation reviews.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitRecommendation = async (appId) => {
    const rec = recMap[appId] || {};
    if (rec.recommendedMarks === undefined || rec.recommendedMarks === "") {
      setError("Enter recommended marks before submitting.");
      return;
    }
    setMessage("");
    setError("");
    try {
      await revaluationApi.recommend(appId, {
        recommendedMarks: Number(rec.recommendedMarks),
        reviewerNote: rec.reviewerNote || "",
      });
      setMessage("Recommendation saved for Admin approval.");
      await load();
    } catch (err) {
      setError(err.message || "Could not save recommendation.");
    }
  };

  if (loading) return <LoadingState label="Loading revaluation reviews…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="TEACHER WORKSPACE · REVALUATION REVIEWS"
        title="Assigned script re-evaluations"
        description="Inspect assigned revaluation petitions and submit recommended marks to the examination controller."
        actions={
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {message && (
        <div className="success-message" style={{ marginBottom: 14 }}>
          <CheckCircle2 size={16} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <section className="panel">
        {apps.length === 0 ? (
          <EmptyState
            title="No revaluation reviews assigned"
            description="Assigned revaluation cases will appear here when delegated by Admin/HOD."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>STUDENT & SUBJECT</th>
                  <th>ORIGINAL MARKS</th>
                  <th>PETITION REASON</th>
                  <th>STATUS</th>
                  <th>RECOMMEND MARKS</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => {
                  const rec = recMap[app._id] || {};
                  return (
                    <tr key={app._id}>
                      <td>
                        <b>{app.student?.name || app.studentName}</b>
                        <div>
                          <small>
                            {app.subject} · {app.exam?.title || ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        {app.originalMarks ?? "—"} / {app.maxMarks ?? 100}
                      </td>
                      <td style={{ whiteSpace: "normal", maxWidth: 260 }}>{app.reason || "—"}</td>
                      <td>
                        <span className="status blue-status">{app.status}</span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            type="number"
                            min={0}
                            max={app.maxMarks || 100}
                            placeholder={String(app.recommendedMarks ?? app.originalMarks ?? 0)}
                            value={rec.recommendedMarks ?? ""}
                            onChange={(e) =>
                              setRecMap((p) => ({
                                ...p,
                                [app._id]: { ...rec, recommendedMarks: e.target.value },
                              }))
                            }
                            style={{
                              width: 85,
                              border: "1px solid #d0d5dd",
                              borderRadius: 6,
                              padding: "5px 8px",
                              fontSize: 12,
                            }}
                          />
                          <input
                            placeholder="Note for Admin…"
                            value={rec.reviewerNote ?? app.reviewerNote ?? ""}
                            onChange={(e) =>
                              setRecMap((p) => ({
                                ...p,
                                [app._id]: { ...rec, reviewerNote: e.target.value },
                              }))
                            }
                            style={{
                              width: 150,
                              border: "1px solid #d0d5dd",
                              borderRadius: 6,
                              padding: "5px 8px",
                              fontSize: 12,
                            }}
                          />
                          <button
                            type="button"
                            className="primary small-button"
                            onClick={() => submitRecommendation(app._id)}
                          >
                            Save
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
      </section>
    </section>
  );
}

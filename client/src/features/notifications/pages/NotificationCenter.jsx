import React, { useCallback, useEffect, useState } from "react";
import { Bell, Check, CheckCircle2, Megaphone, Plus, RefreshCw, Send } from "lucide-react";
import PageHeader from "../../../components/common/PageHeader";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";
import { notificationsApi } from "../../../api/notifications.api";
import { announcementsApi } from "../../../api/announcements.api";

export default function NotificationCenter({ role = "Student", user, onChanged }) {
  const [notifications, setNotifications] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [form, setForm] = useState({
    title: "",
    body: "",
    audienceRole: "All",
    department: user?.role === "HOD" ? user?.department || "" : "",
    publishNow: true,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const canPublish = ["Admin", "HOD"].includes(role);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nRes, aRes] = await Promise.all([
        notificationsApi.list(),
        announcementsApi.list(canPublish ? { includeAll: true } : {}),
      ]);
      setNotifications(Array.isArray(nRes) ? nRes : []);
      setAnnouncements(Array.isArray(aRes) ? aRes : []);
    } catch (err) {
      setError(err.message || "Could not load notifications and announcements.");
    } finally {
      setLoading(false);
    }
  }, [canPublish]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id) => {
    try {
      await notificationsApi.markRead(id);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || "Could not mark notification as read.");
    }
  };

  const createAnnouncement = async (e) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await announcementsApi.create(form);
      setMessage(
        form.publishNow ? "Announcement published and recipients notified." : "Announcement saved as draft."
      );
      setForm((p) => ({ ...p, title: "", body: "" }));
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || "Could not create announcement.");
    }
  };

  const publishDraft = async (id) => {
    setMessage("");
    setError("");
    try {
      await announcementsApi.publish(id);
      setMessage("Announcement published and recipients notified.");
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || "Could not publish announcement.");
    }
  };

  if (loading) return <LoadingState label="Loading notifications & announcements…" />;

  return (
    <section className="feature-page">
      <PageHeader
        eyebrow="COMMUNICATION · NOTIFICATIONS & ANNOUNCEMENTS"
        title="Notifications & institutional announcements"
        description="Stay updated on exam schedules, paper review feedback, result publications, revaluation decisions, and official notices."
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

      <div className="people-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>
                <Bell size={17} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Personal Notifications ({notifications.filter((n) => !n.readAt).length} unread)
              </h2>
              <p>Event alerts delivered to your CampusExam account.</p>
            </div>
          </div>
          {notifications.length === 0 ? (
            <EmptyState title="No notifications yet" description="You're all caught up." />
          ) : (
            notifications.map((n) => (
              <div key={n._id} className="list-row" style={{ opacity: n.readAt ? 0.65 : 1 }}>
                <div className="row-icon blue-bg">
                  <Bell size={16} />
                </div>
                <div className="row-main">
                  <b>{n.title}</b>
                  <small>{n.message}</small>
                  <small>{new Date(n.createdAt).toLocaleString()}</small>
                </div>
                {!n.readAt ? (
                  <button type="button" className="secondary small-button" onClick={() => markRead(n._id)}>
                    <Check size={13} /> Mark read
                  </button>
                ) : (
                  <span className="status gray-status">Read</span>
                )}
              </div>
            ))
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>
                <Megaphone size={17} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Announcements Noticeboard
              </h2>
              <p>Official circulars from Examination Cell and Department HODs.</p>
            </div>
          </div>

          {canPublish && (
            <form
              onSubmit={createAnnouncement}
              className="people-form"
              style={{ marginBottom: 18, paddingBottom: 18, borderBottom: "1px solid #eef0f5" }}
            >
              <label>
                Announcement Title
                <input
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Semester III Practical Timetable Released"
                  required
                />
              </label>
              <label>
                Notice Message
                <textarea
                  rows={3}
                  value={form.body}
                  onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
                  required
                  style={{ width: "100%", border: "1px solid #dfe5ef", borderRadius: 9, padding: 10 }}
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label>
                  Target Role
                  <select
                    value={form.audienceRole}
                    onChange={(e) => setForm((p) => ({ ...p, audienceRole: e.target.value }))}
                  >
                    <option value="All">All Roles</option>
                    <option value="Student">Students Only</option>
                    <option value="Teacher">Teachers Only</option>
                    <option value="HOD">HODs Only</option>
                  </select>
                </label>
                <label>
                  Department Scope
                  <input
                    value={form.department}
                    onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                    disabled={role === "HOD"}
                    placeholder="Optional (leave blank for campus-wide)"
                  />
                </label>
              </div>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  style={{ width: 16, minHeight: 16 }}
                  checked={form.publishNow}
                  onChange={(e) => setForm((p) => ({ ...p, publishNow: e.target.checked }))}
                />
                Publish & notify target users immediately
              </label>
              <button type="submit" className="primary">
                <Plus size={15} /> {form.publishNow ? "Publish Announcement" : "Save Draft"}
              </button>
            </form>
          )}

          {announcements.length === 0 ? (
            <EmptyState
              title="No announcements"
              description="Published institutional announcements appear here."
            />
          ) : (
            announcements.map((a) => (
              <div key={a._id} className="list-row">
                <div className="row-icon purple-bg">
                  <Megaphone size={16} />
                </div>
                <div className="row-main">
                  <b>{a.title}</b>
                  <small style={{ color: "#334155" }}>{a.body}</small>
                  <small>
                    Audience: {(a.audience || []).join(", ") || a.audienceRole || "All"}
                    {a.department ? ` · ${a.department}` : ""} ·{" "}
                    {a.publishedAt ? new Date(a.publishedAt).toLocaleString() : "Draft"}
                  </small>
                </div>
                {!a.publishedAt && canPublish ? (
                  <button type="button" className="primary small-button" onClick={() => publishDraft(a._id)}>
                    <Send size={13} /> Publish
                  </button>
                ) : (
                  <span className={`status ${a.publishedAt ? "green-status" : "gray-status"}`}>
                    {a.publishedAt ? "Published" : "Draft"}
                  </span>
                )}
              </div>
            ))
          )}
        </section>
      </div>
    </section>
  );
}

export default function EmptyState({
  title = "Nothing here yet",
  description = "Records will appear here when available.",
  action,
}) {
  return (
    <div className="state-panel">
      <span className="empty-state-icon">◇</span>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  );
}

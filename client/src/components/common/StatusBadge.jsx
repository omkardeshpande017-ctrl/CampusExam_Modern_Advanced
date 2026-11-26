export default function StatusBadge({ status = "UNKNOWN" }) {
  const key = String(status).toLowerCase().replaceAll("_", "-");
  return <span className={`status-badge status-${key}`}>{String(status).replaceAll("_", " ")}</span>;
}

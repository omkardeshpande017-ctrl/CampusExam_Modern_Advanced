export default function DataTable({
  columns = [],
  rows = [],
  rowKey = "_id",
  emptyMessage = "No records found.",
}) {
  if (!rows.length) return <div className="table-empty">{emptyMessage}</div>;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r[rowKey] || i}>
              {columns.map((c) => (
                <td key={c.key}>{c.render ? c.render(r[c.key], r) : (r[c.key] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

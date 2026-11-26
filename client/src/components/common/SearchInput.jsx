export default function SearchInput({ value, onChange, placeholder = "Search records…" }) {
  return (
    <label className="search-input">
      <span aria-hidden="true">⌕</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </label>
  );
}

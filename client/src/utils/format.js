export const formatNumber = (value) => new Intl.NumberFormat().format(Number(value || 0));
export const formatPercent = (value, digits = 1) => `${Number(value || 0).toFixed(digits)}%`;
export const initials = (name) =>
  String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
export const titleCase = (value) =>
  String(value || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

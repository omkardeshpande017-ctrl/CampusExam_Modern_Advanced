import { get, getStoredToken } from "./http";

const BASE_URL = import.meta.env.VITE_API_URL || "/api";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const reportsApi = {
  overview: () => get(`/reports/overview`),
  institutional: (params) => get(`/reports/institutional${qs(params)}`),
  downloadResultsCsv: async (params = {}) => {
    const token = getStoredToken();
    const res = await fetch(`${BASE_URL}/reports/results.csv${qs(params)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campusexam-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
};

import { buildQueryString, get, getStoredToken } from "./http";

const BASE_URL = import.meta.env.VITE_API_URL || "/api";

export const reportsApi = {
  overview: () => get(`/reports/overview`),
  institutional: (params) => get(`/reports/institutional${buildQueryString(params)}`),
  downloadResultsCsv: async (params = {}) => {
    const token = getStoredToken();
    const res = await fetch(`${BASE_URL}/reports/results.csv${buildQueryString(params)}`, {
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

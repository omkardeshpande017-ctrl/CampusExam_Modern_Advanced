import { buildQueryString, get, post, patch, getStoredToken } from "./http";

const BASE_URL = import.meta.env.VITE_API_URL || "/api";

export const usersApi = {
  list: (params) => get(`/users${buildQueryString(params)}`),
  create: (a, b) => post(`/users`, b ?? a),
  update: (id, data) => patch(`/users/${id}`, data),
  setStatus: (id, active) => patch(`/users/${id}/status`, { active }),
  resetPassword: (id, password) => post(`/users/${id}/reset-password`, { password }),
  importCsv: (csvText, dryRun = false) => post(`/users/import-csv`, { csvText, dryRun }),
  registrationRequests: () => get(`/users/registration-requests`),
  approveRequest: (id) => post(`/users/registration-requests/${id}/approve`, {}),
  rejectRequest: (id, reason = "") => post(`/users/registration-requests/${id}/reject`, { reason }),
  exportCsvUrl: () => `${BASE_URL}/users/export.csv`,
  downloadExportCsv: async () => {
    const token = getStoredToken();
    const res = await fetch(`${BASE_URL}/users/export.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campusexam-users.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
};

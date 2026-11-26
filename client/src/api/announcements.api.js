import { get, post, patch } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const announcementsApi = {
  list: (params) => get(`/announcements${qs(params)}`),
  create: (a, b) => post(`/announcements`, b ?? a),
  publish: (id, data = {}) => patch(`/announcements/${id}/publish`, data),
};

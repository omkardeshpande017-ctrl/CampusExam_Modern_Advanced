import { buildQueryString, get, post, patch } from "./http";

export const announcementsApi = {
  list: (params) => get(`/announcements${buildQueryString(params)}`),
  create: (a, b) => post(`/announcements`, b ?? a),
  publish: (id, data = {}) => patch(`/announcements/${id}/publish`, data),
};

import { get, patch } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const notificationsApi = {
  list: (params) => get(`/notifications${qs(params)}`),
  markRead: (id, data = {}) => patch(`/notifications/${id}/read`, data),
};

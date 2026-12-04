import { buildQueryString, get, patch } from "./http";

export const notificationsApi = {
  list: (params) => get(`/notifications${buildQueryString(params)}`),
  markRead: (id, data = {}) => patch(`/notifications/${id}/read`, data),
};

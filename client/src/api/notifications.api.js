import { get, post, put, patch, del } from "./http";
export const notificationsApi = {
  list: () => get(`/notifications`),
  markRead: (id, data) => patch(`/notifications/${id}/read`, data),
};

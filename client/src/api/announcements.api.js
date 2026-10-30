import { get, post, put, patch, del } from "./http";
export const announcementsApi = {
  list: () => get(`/announcements`),
  create: (id, data) => post(`/announcements`, data),
  publish: (id, data) => patch(`/announcements/${id}/publish`, data),
};

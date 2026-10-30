import { get, post, put, patch, del } from "./http";
export const subjectsApi = {
  list: () => get(`/admin/subjects`),
  create: (id, data) => post(`/admin/subjects`, data),
  update: (id, data) => patch(`/admin/subjects/${id}`, data),
};

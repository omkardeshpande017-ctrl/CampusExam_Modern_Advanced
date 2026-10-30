import { get, post, put, patch, del } from "./http";
export const coursesApi = {
  list: () => get(`/admin/courses`),
  create: (id, data) => post(`/admin/courses`, data),
  update: (id, data) => patch(`/admin/courses/${id}`, data),
};

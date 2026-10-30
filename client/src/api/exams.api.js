import { get, post, put, patch, del } from "./http";
export const examsApi = {
  list: () => get(`/exams`),
  create: (id, data) => post(`/admin/exams`, data),
  update: (id, data) => patch(`/admin/exams/${id}`, data),
  setStatus: (id, data) => patch(`/admin/exams/${id}/status`, data),
};

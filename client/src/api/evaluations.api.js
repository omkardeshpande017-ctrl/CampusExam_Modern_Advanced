import { get, post, put, patch, del } from "./http";
export const evaluationsApi = {
  pending: () => get(`/teacher/evaluations/pending`),
  submit: (id, data) => post(`/teacher/evaluations/${id}/submit`, data),
};

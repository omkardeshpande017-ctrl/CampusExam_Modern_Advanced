import { get, post, patch } from "./http";

export const resultsApi = {
  list: () => get(`/results`),
  approve: (id, data = {}) => patch(`/results/${id}/approve`, data),
  publish: (id, data = {}) => post(`/results/${id}/publish`, data),
  publishExam: (examId) => post(`/results/exam/${examId}/publish`, {}),
};

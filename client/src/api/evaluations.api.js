import { get, put, post } from "./http";

export const evaluationsApi = {
  dashboard: () => get(`/evaluations/dashboard`),
  pending: () => get(`/evaluations/pending`),
  getAttempt: (attemptId) => get(`/evaluations/attempt/${attemptId}`),
  saveProgress: (attemptId, data) => put(`/evaluations/attempt/${attemptId}`, data),
  submit: (attemptId, data) => post(`/evaluations/attempt/${attemptId}/submit`, data),
  reEvaluate: (attemptId, data) => post(`/evaluations/attempt/${attemptId}/re-evaluate`, data),
};

import { get, post, put } from "./http";

export const attemptsApi = {
  my: () => get(`/attempts/my`),
  getById: (id) => get(`/attempts/${id}`),
  start: (examId, data = {}) => post(`/attempts/exam/${examId}/start`, data),
  questions: (id) => get(`/attempts/${id}/questions`),
  saveAnswers: (id, data) => put(`/attempts/${id}/answers`, data),
  submit: (id, data = {}) => post(`/attempts/${id}/submit`, data),
};

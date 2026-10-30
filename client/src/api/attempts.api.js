import { get, post, put, patch, del } from "./http";
export const attemptsApi = {
  start: (id, data) => post(`/student/attempts/exam/${examId}/start`, data),
  saveAnswers: (id, data) => put(`/student/attempts/${id}/answers`, data),
  submit: (id, data) => post(`/student/attempts/${id}/submit`, data),
};

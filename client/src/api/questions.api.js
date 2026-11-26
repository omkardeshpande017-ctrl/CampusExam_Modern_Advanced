import { get, post, patch, del } from "./http";

export const questionsApi = {
  list: (examId) => get(`/question-bank/exam/${examId}`),
  create: (examId, data) => post(`/question-bank/exam/${examId}`, data),
  update: (id, data) => patch(`/question-bank/${id}`, data),
  remove: (id) => del(`/question-bank/${id}`),
};

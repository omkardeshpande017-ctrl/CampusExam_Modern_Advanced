import { get, post, put, patch, del } from "./http";
export const questionsApi = {
  list: (id) => get(`/teacher/questions/exam/${id}`),
  create: (id, data) => post(`/teacher/questions/exam/${examId}`, data),
  update: (id, data) => patch(`/teacher/questions/${id}`, data),
  remove: (id) => del(`/teacher/questions/${id}`),
};

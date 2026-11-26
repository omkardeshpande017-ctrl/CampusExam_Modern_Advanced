import axios from "axios";
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("ce_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const academicApi = {
  departments: () => api.get("/academics/departments").then((r) => r.data),
  createDepartment: (data) => api.post("/academics/departments", data).then((r) => r.data),
  courses: () => api.get("/academics/courses").then((r) => r.data),
  createCourse: (data) => api.post("/academics/courses", data).then((r) => r.data),
  subjects: (params) => api.get("/academics/subjects", { params }).then((r) => r.data),
  createSubject: (data) => api.post("/academics/subjects", data).then((r) => r.data),
};
export const questionBankApi = {
  list: (examId) => api.get(`/question-bank/exam/${examId}`).then((r) => r.data),
  create: (examId, data) => api.post(`/question-bank/exam/${examId}`, data).then((r) => r.data),
  update: (id, data) => api.patch(`/question-bank/${id}`, data).then((r) => r.data),
  remove: (id) => api.delete(`/question-bank/${id}`),
};
export const attemptApi = {
  start: (examId) => api.post(`/attempts/exam/${examId}/start`).then((r) => r.data),
  questions: (id) => api.get(`/attempts/${id}/questions`).then((r) => r.data),
  save: (id, answers) => api.put(`/attempts/${id}/answers`, { answers }).then((r) => r.data),
  submit: (id) => api.post(`/attempts/${id}/submit`).then((r) => r.data),
};
export const notificationApi = {
  list: (params) => api.get("/notifications", { params }).then((r) => r.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((r) => r.data),
};
export const announcementApi = {
  list: () => api.get("/announcements").then((r) => r.data),
  create: (data) => api.post("/announcements", data).then((r) => r.data),
  publish: (id) => api.patch(`/announcements/${id}/publish`).then((r) => r.data),
};
export const reportApi = {
  overview: () => api.get("/reports/overview").then((r) => r.data),
  downloadResultsCsv: async () => {
    const response = await api.get("/reports/results.csv", { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "campusexam-results.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  },
};

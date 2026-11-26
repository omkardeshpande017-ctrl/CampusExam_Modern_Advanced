import { get, post, patch, del } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const examsApi = {
  list: (params) => get(`/exams${qs(params)}`),
  getById: (id) => get(`/exams/${id}`),
  eligibility: (id) => get(`/exams/${id}/eligibility`),
  eligibleStudentsPreview: (params) => get(`/exams/eligible-students-preview${qs(params)}`),
  studentDirectory: () => get(`/exams/students/directory`),
  assignStudents: (id, studentIds) => patch(`/exams/${id}/assign-students`, { studentIds }),
  create: (data) => post(`/exams`, data),
  fromApprovedPaper: (paperId, data) => post(`/exams/from-approved-paper/${paperId}`, data),
  reschedule: (id, data) => patch(`/exams/${id}/reschedule`, data),
  setStatus: (id, data) => patch(`/exams/${id}/status`, data),
  monitoring: (params) => get(`/operations/monitoring${qs(params)}`),
};

export const facultyAssignmentsApi = {
  list: (params) => get(`/faculty-assignments${qs(params)}`),
  workload: (params) => get(`/faculty-assignments/workload${qs(params)}`),
  create: (data) => post(`/faculty-assignments`, data),
  update: (id, data) => patch(`/faculty-assignments/${id}`, data),
  deactivate: (id) => patch(`/faculty-assignments/${id}/deactivate`, {}),
};

export const paperSubmissionsApi = {
  list: (params) => get(`/paper-submissions${qs(params)}`),
  create: (data) => post(`/paper-submissions`, data),
  update: (id, data) => patch(`/paper-submissions/${id}`, data),
  review: (id, data) => patch(`/paper-submissions/${id}/review`, data),
};

export const questionBankApi = {
  list: (params) => get(`/question-bank${qs(params)}`),
  listByExam: (examId) => get(`/question-bank/exam/${examId}`),
  create: (data) => post(`/question-bank`, data),
  createForExam: (examId, data) => post(`/question-bank/exam/${examId}`, data),
  buildPaper: (data) => post(`/question-bank/build-paper`, data),
  update: (id, data) => patch(`/question-bank/${id}`, data),
  remove: (id) => del(`/question-bank/${id}`),
};

export const operationsApi = {
  dashboard: () => get(`/operations/dashboard`),
  monitoring: (params) => get(`/operations/monitoring${qs(params)}`),
  readiness: (examId) => get(`/operations/exam-readiness/${examId}`),
  audit: (params) => get(`/operations/audit${qs(params)}`),
};

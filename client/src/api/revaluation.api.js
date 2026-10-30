import { get, post, put, patch, del } from "./http";
export const revaluationApi = {
  windows: () => get(`/admin/revaluation-windows`),
  applications: () => get(`/student/revaluation-applications`),
  apply: (id, data) => post(`/student/revaluation-applications`, data),
  decide: (id, data) => post(`/admin/revaluation-applications/${id}/decision`, data),
};

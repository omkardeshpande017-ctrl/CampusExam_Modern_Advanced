import { get, post, put, patch, del } from "./http";
export const reportsApi = {
  overview: () => get(`/reports/overview`),
  department: (id) => get(`/reports/departments/${id}`),
};

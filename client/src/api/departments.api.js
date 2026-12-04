import { buildQueryString, get, post, patch } from "./http";

export const departmentsApi = {
  list: (params) => get(`/academics/departments${buildQueryString(params)}`),
  create: (a, b) => post(`/academics/departments`, b ?? a),
  update: (id, data) => patch(`/academics/departments/${id}`, data),
};

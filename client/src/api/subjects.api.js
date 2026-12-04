import { buildQueryString, get, post, patch } from "./http";

export const subjectsApi = {
  list: (params) => get(`/academics/subjects${buildQueryString(params)}`),
  create: (a, b) => post(`/academics/subjects`, b ?? a),
  update: (id, data) => patch(`/academics/subjects/${id}`, data),
};

import { buildQueryString, get, post, patch } from "./http";

export const coursesApi = {
  list: (params) => get(`/academics/courses${buildQueryString(params)}`),
  create: (a, b) => post(`/academics/courses`, b ?? a),
  update: (id, data) => patch(`/academics/courses/${id}`, data),
};

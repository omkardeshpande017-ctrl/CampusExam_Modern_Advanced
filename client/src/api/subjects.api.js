import { get, post, patch } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const subjectsApi = {
  list: (params) => get(`/academics/subjects${qs(params)}`),
  create: (a, b) => post(`/academics/subjects`, b ?? a),
  update: (id, data) => patch(`/academics/subjects/${id}`, data),
};

import { get, post, patch } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const departmentsApi = {
  list: (params) => get(`/academics/departments${qs(params)}`),
  create: (a, b) => post(`/academics/departments`, b ?? a),
  update: (id, data) => patch(`/academics/departments/${id}`, data),
};

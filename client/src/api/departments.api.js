import { get, post, put, patch, del } from "./http";
export const departmentsApi = {
  list: () => get(`/admin/departments`),
  create: (id, data) => post(`/admin/departments`, data),
  update: (id, data) => patch(`/admin/departments/${id}`, data),
};

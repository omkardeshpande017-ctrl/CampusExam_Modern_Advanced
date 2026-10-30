import { get, post, put, patch, del } from "./http";
export const usersApi = {
  list: () => get(`/admin/users`),
  create: (id, data) => post(`/admin/users`, data),
  update: (id, data) => patch(`/admin/users/${id}`, data),
};

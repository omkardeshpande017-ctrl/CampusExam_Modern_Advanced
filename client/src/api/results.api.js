import { get, post, put, patch, del } from "./http";
export const resultsApi = {
  list: () => get(`/results`),
  publish: (id, data) => post(`/admin/results/${id}/publish`, data),
};

import { get, post, put, del } from "./http";

export const tabletSheetsApi = {
  getSheet: (attemptId) => get(`/tablet-sheets/${attemptId}`),
  getStatus: (attemptId) => get(`/tablet-sheets/${attemptId}/status`),
  getRevisions: (attemptId) => get(`/tablet-sheets/${attemptId}/revisions`),
  getForReview: (attemptId) => get(`/tablet-sheets/${attemptId}/review`),
  savePage: (attemptId, data) => put(`/tablet-sheets/${attemptId}/page`, data),
  syncQueue: (attemptId, operations) => post(`/tablet-sheets/${attemptId}/sync`, { operations }),
  saveMeta: (attemptId, data) => put(`/tablet-sheets/${attemptId}/meta`, data),
  deletePage: (attemptId, pageNumber) => del(`/tablet-sheets/${attemptId}/page/${pageNumber}`),
  submit: (attemptId, data = {}) => post(`/tablet-sheets/${attemptId}/submit`, data),
};

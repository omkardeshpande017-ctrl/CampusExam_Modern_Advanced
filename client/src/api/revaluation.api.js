import { buildQueryString, get, post, patch } from "./http";

export const revaluationApi = {
  windows: () => get(`/revaluation/windows`),
  createWindow: (data) => post(`/revaluation/windows`, data),
  setWindowStatus: (id, status) => patch(`/revaluation/windows/${id}/status`, { status }),
  applications: (params) => get(`/revaluation/applications${buildQueryString(params)}`),
  apply: (a, b) => post(`/revaluation/applications`, b ?? a),
  assignReviewer: (id, assignedReviewer) =>
    patch(`/revaluation/applications/${id}/assign-reviewer`, { assignedReviewer }),
  recommend: (id, data) => patch(`/revaluation/applications/${id}/recommend`, data),
  decide: (id, data) => patch(`/revaluation/applications/${id}/decision`, data),
};

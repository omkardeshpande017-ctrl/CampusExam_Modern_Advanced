import { get, post, patch } from "./http";

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const revaluationApi = {
  windows: () => get(`/revaluation/windows`),
  createWindow: (data) => post(`/revaluation/windows`, data),
  setWindowStatus: (id, status) => patch(`/revaluation/windows/${id}/status`, { status }),
  applications: (params) => get(`/revaluation/applications${qs(params)}`),
  apply: (a, b) => post(`/revaluation/applications`, b ?? a),
  assignReviewer: (id, assignedReviewer) =>
    patch(`/revaluation/applications/${id}/assign-reviewer`, { assignedReviewer }),
  recommend: (id, data) => patch(`/revaluation/applications/${id}/recommend`, data),
  decide: (id, data) => patch(`/revaluation/applications/${id}/decision`, data),
};

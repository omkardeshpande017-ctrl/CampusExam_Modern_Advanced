const BASE_URL = import.meta.env.VITE_API_URL || "/api";
export class ApiError extends Error {
  constructor(message, status = 500, details = null) { super(message); this.name = "ApiError"; this.status = status; this.details = details; }
}
export async function request(path, options = {}) {
  const token = localStorage.getItem("ce_token");
  const headers = { Accept: "application/json", ...options.headers };
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  const type = response.headers.get("content-type") || "";
  const payload = type.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) throw new ApiError(payload?.message || `Request failed (${response.status})`, response.status, payload);
  return payload;
}
export const get = (path) => request(path);
export const post = (path, data) => request(path, { method: "POST", body: JSON.stringify(data) });
export const put = (path, data) => request(path, { method: "PUT", body: JSON.stringify(data) });
export const patch = (path, data) => request(path, { method: "PATCH", body: JSON.stringify(data) });
export const del = (path) => request(path, { method: "DELETE" });

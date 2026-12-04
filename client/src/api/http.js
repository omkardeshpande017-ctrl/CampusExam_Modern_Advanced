const BASE_URL = import.meta.env.VITE_API_URL || "/api";

export function getStoredToken() {
  return localStorage.getItem("ce_token") || sessionStorage.getItem("ce_token") || null;
}

export function setStoredToken(token, rememberMe = true) {
  localStorage.removeItem("ce_token");
  sessionStorage.removeItem("ce_token");
  if (!token) return;
  if (rememberMe) {
    localStorage.setItem("ce_token", token);
  } else {
    sessionStorage.setItem("ce_token", token);
  }
}

export function clearStoredToken() {
  localStorage.removeItem("ce_token");
  sessionStorage.removeItem("ce_token");
}

export class ApiError extends Error {
  constructor(message, status = 500, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

export async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = { Accept: "application/json", ...options.headers };
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError("Unable to reach the CampusExam server. Check your connection.", 0, null);
  }

  const type = response.headers.get("content-type") || "";
  const payload = type.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    const serverMessage =
      typeof payload === "object" && payload?.message
        ? payload.message
        : `Request failed (${response.status})`;
    if (response.status === 401 && path !== "/auth/login") {
      clearStoredToken();
      window.dispatchEvent(new CustomEvent("ce:session-expired", { detail: { message: serverMessage } }));
    }
    throw new ApiError(serverMessage, response.status, payload);
  }
  return payload;
}

/**
 * Serializes a flat parameter object into a URL query string, omitting empty values.
 *
 * @param {Record<string, unknown>} [params]
 * @returns {string} Leading `?query` string or empty string.
 */
export function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

export const get = (path) => request(path);
export const post = (path, data) => request(path, { method: "POST", body: JSON.stringify(data) });
export const put = (path, data) => request(path, { method: "PUT", body: JSON.stringify(data) });
export const patch = (path, data) => request(path, { method: "PATCH", body: JSON.stringify(data) });
export const del = (path) => request(path, { method: "DELETE" });

import { get, post, put } from "./http";

export const authApi = {
  login: (data) => post("/auth/login", data),
  registerRequest: (data) => post("/auth/register", data),
  logout: () => post("/auth/logout", {}),
  me: () => get("/auth/me"),
  requestPasswordReset: (email) => post("/auth/forgot-password", { email }),
  verifyResetToken: (token) => get(`/auth/reset-password/verify?token=${encodeURIComponent(token)}`),
  resetPassword: (token, password) => post("/auth/reset-password", { token, password }),
  changePassword: (currentPassword, newPassword) =>
    post("/auth/change-password", { currentPassword, newPassword }),
  getInstitution: () => get("/institution"),
  updateInstitution: (data) => put("/institution", data),
};

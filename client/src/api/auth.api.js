import { get, post } from "./http";

export const authApi = {
  login: data => post("/auth/login", data),
  me: () => get("/auth/me"),
  requestPasswordReset: email => post("/auth/forgot-password", { email }),
  resetPassword: (token, password) => post("/auth/reset-password", { token, password }),
  changePassword: (currentPassword, newPassword) => post("/auth/change-password", { currentPassword, newPassword })
};

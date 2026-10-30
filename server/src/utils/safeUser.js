export function safeUser(user) {
  if (!user) return null;
  const value = typeof user.toObject === "function" ? user.toObject() : { ...user };
  for (const key of ["password", "passwordHash", "resetToken", "refreshToken"]) delete value[key];
  return value;
}

export function isStrongPassword(value) {
  const password = String(value || "");
  return (
    password.length >= 10 &&
    password.length <= 128 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export function roleCapacityMessage(role, { adminCount = 0, hodCount = 0 } = {}) {
  if (role === "Admin" && adminCount >= 2) return "The system supports only two Admin accounts.";
  if (role === "HOD" && hodCount >= 1) return "Only one HOD account is allowed.";
  return null;
}

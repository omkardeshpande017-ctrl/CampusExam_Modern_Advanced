const permissions = {
  ADMIN: [
    "users:read",
    "users:write",
    "academics:write",
    "exams:write",
    "results:publish",
    "revaluation:manage",
    "audit:read",
  ],
  HOD: ["department:read", "department:reports", "evaluations:monitor"],
  TEACHER: ["assigned-exams:read", "questions:write", "evaluations:write", "revaluation:review"],
  STUDENT: ["own-exams:read", "attempts:write", "own-results:read", "revaluation:apply"],
};
export const permissionsFor = (role) => permissions[String(role || "").toUpperCase()] || [];
export const can = (role, permission) => permissionsFor(role).includes(permission);

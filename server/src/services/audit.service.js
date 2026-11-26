import AuditLog from "../models/AuditLog.js";
export function recordAudit(
  { actorId, action, resourceType, resourceId, before = null, after = null, reason = "" },
  req = {}
) {
  return AuditLog.create({
    actor: actorId || null,
    action,
    resourceType,
    resourceId: String(resourceId || ""),
    before,
    after,
    reason,
    ipAddress: req.ip || null,
    userAgent: req.get?.("user-agent") || null,
  });
}

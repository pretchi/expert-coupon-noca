export function recoverAbandonedOpenLigaStatus(previousStatus, now = Date.now(), timeoutMs = 150000) {
  if (previousStatus?.state !== "request_started") return null;
  const startedAt = Date.parse(previousStatus.last_attempt_at || "");
  if (Number.isFinite(startedAt) && now - startedAt <= timeoutMs) return null;
  return {
    ...previousStatus,
    state: "failed",
    error: "Previous OpenLigaDB attempt was interrupted before a terminal status was written.",
    completed_at: new Date(now).toISOString()
  };
}

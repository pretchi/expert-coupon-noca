export function summarizeTaskStatus(taskQueue, taskName, agentId = null) {
  const rows = (Array.isArray(taskQueue) ? taskQueue : []).filter(row =>
    row?.task === taskName && (agentId === null || row.assigned_agent === agentId)
  );
  if (!rows.length) return "queued";
  const completed = rows.filter(row => row.status === "completed").length;
  const reviewRequired = rows.filter(row => row.status === "review_required").length;
  if (completed === rows.length) return "completed";
  if (completed > 0) return "in_progress";
  if (reviewRequired > 0) return "review_required";
  return "queued";
}

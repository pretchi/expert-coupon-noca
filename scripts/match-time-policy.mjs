export function staleUpcomingGraceHours(sport) {
  const value = String(sport || "").trim().toLowerCase();
  if (value === "cricket") return 36;
  if (value === "tennis") return 12;
  if (value === "football" || value === "basketball") return 6;
  return 24;
}

export function isBeyondUpcomingGrace(kickoffMs, nowMs, sport) {
  if (!Number.isFinite(kickoffMs) || !Number.isFinite(nowMs)) return false;
  return kickoffMs < nowMs - staleUpcomingGraceHours(sport) * 60 * 60 * 1000;
}

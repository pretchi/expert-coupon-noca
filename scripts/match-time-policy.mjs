export function staleUpcomingGraceHours(sport) {
  const value = String(sport || "").trim().toLowerCase();
  if (value === "cricket") return 36;
  if (value === "tennis") return 8;
  if (value === "football" || value === "basketball") return 3;
  return 12;
}

export function staleLiveGraceHours(sport) {
  const value = String(sport || "").trim().toLowerCase();
  if (value === "tennis") return 18;
  if (value === "cricket") return 48;
  if (value === "football" || value === "basketball") return 12;
  return 24;
}

export function isBeyondUpcomingGrace(kickoffMs, nowMs, sport) {
  if (!Number.isFinite(kickoffMs) || !Number.isFinite(nowMs)) return false;
  return kickoffMs < nowMs - staleUpcomingGraceHours(sport) * 60 * 60 * 1000;
}

export function isBeyondLiveGrace(kickoffMs, nowMs, sport) {
  if (!Number.isFinite(kickoffMs) || !Number.isFinite(nowMs)) return false;
  return kickoffMs < nowMs - staleLiveGraceHours(sport) * 60 * 60 * 1000;
}

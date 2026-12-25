export function isHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isValidFootballResult(row) {
  return Boolean(row && typeof row === "object" &&
    Number.isFinite(Date.parse(row.date || "")) &&
    Number.isFinite(row.goals_for) && row.goals_for >= 0 &&
    Number.isFinite(row.goals_against) && row.goals_against >= 0 &&
    ["W", "D", "L"].includes(row.result) &&
    isHttpUrl(row.source_url));
}

export function isValidBasketballResult(row) {
  return Boolean(row && typeof row === "object" &&
    Number.isFinite(Date.parse(row.date || "")) &&
    Number.isFinite(row.points_for) && row.points_for >= 0 &&
    Number.isFinite(row.points_against) && row.points_against >= 0 &&
    Number.isFinite(row.total_points) &&
    row.total_points === row.points_for + row.points_against &&
    ["W", "L"].includes(row.result) &&
    isHttpUrl(row.source_url));
}

export function isValidSampleSummary(summary) {
  return Boolean(summary && typeof summary === "object" &&
    Number.isInteger(summary.sample_size) && summary.sample_size >= 0 &&
    (summary.win_rate === null ||
      (Number.isFinite(summary.win_rate) && summary.win_rate >= 0 && summary.win_rate <= 100)));
}

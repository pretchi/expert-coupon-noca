const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const competitionSlugs = new Map([
  ["nba", "nba"],
  ["ncaa men s basketball", "mens-college-basketball"]
]);

export function isBasketballResultFromCompetition(row, expectedCompetition, expectedTeamName = null) {
  const expectedSlug = competitionSlugs.get(normalize(expectedCompetition));
  if (!expectedSlug || !row?.source_url) return false;
  try {
    const url = new URL(row.source_url);
    if (row.historical_sample_type === "verified_archive") {
      const validArchive = row.sport === "basketball" && row.archived === true &&
        normalize(row.competition) === normalize(expectedCompetition) &&
        Number.isFinite(Date.parse(row.verified_at || "")) &&
        Number.isFinite(Date.parse(row.date || "")) &&
        Number.isFinite(Number(row.points_for)) && Number(row.points_for) >= 0 &&
        Number.isFinite(Number(row.points_against)) && Number(row.points_against) >= 0 &&
        ["W", "L"].includes(row.result) && ["http:", "https:"].includes(url.protocol);
      return validArchive && (expectedTeamName === null || normalize(row.team) === normalize(expectedTeamName));
    }
    if (url.hostname !== "site.api.espn.com") return false;
    const validPath = url.pathname === `/apis/site/v2/sports/basketball/${expectedSlug}/teams/${encodeURIComponent(String(url.pathname.split("/").at(-2) || ""))}/schedule`;
    return validPath && (expectedTeamName === null || normalize(row.team) === normalize(expectedTeamName));
  } catch {
    return false;
  }
}

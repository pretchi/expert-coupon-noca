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
    if (url.hostname !== "site.api.espn.com") return false;
    const validPath = url.pathname === `/apis/site/v2/sports/basketball/${expectedSlug}/teams/${encodeURIComponent(String(url.pathname.split("/").at(-2) || ""))}/schedule`;
    return validPath && (expectedTeamName === null || normalize(row.team) === normalize(expectedTeamName));
  } catch {
    return false;
  }
}

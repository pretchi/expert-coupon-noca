const normalizeCompetition = value => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/\b20\d{2}(?:\s*[/–-]\s*20?\d{2})?\b/g, " ")
  .replace(/\b(football|soccer|league|liga)\b/g, word => word === "league" || word === "liga" ? "league" : word)
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

export function assessOpenLigaCompetitionCoverage(matches = [], catalogue = [], now = Date.now()) {
  const horizon = now + 30 * 86400000;
  const recentCutoff = now - 7 * 86400000;
  const candidates = new Map();
  for (const match of matches) {
    const kickoff = Date.parse(match?.date || "");
    const sport = String(match?.sport || "");
    const competition = String(match?.competition || match?.league || "").trim();
    if (!competition || !["football", "basketball"].includes(sport) ||
        !Number.isFinite(kickoff) || kickoff < recentCutoff || kickoff > horizon) continue;
    const key = sport + "|" + normalizeCompetition(competition);
    if (!candidates.has(key)) candidates.set(key, { sport, competition, fixtures: 0 });
    candidates.get(key).fixtures++;
  }
  return [...candidates.values()].map(item => {
    const target = normalizeCompetition(item.competition);
    const matchesInCatalogue = catalogue.filter(league =>
      String(league?.sport?.sportId) === (item.sport === "football" ? "1" : "13") &&
      normalizeCompetition(league?.leagueName) === target
    );
    return {
      sport: item.sport,
      competition: item.competition,
      upcoming_fixtures: item.fixtures,
      status: matchesInCatalogue.length ? "covered" : "not_covered",
      catalogue_matches: matchesInCatalogue.map(league => ({
        name: league.leagueName,
        shortcut: league.leagueShortcut,
        season: league.leagueSeason
      }))
    };
  });
}

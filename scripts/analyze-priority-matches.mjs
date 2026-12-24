import fs from "node:fs/promises";

const matchesFile = "data/matches.json";
const boardFile = "data/agent-board.json";
const input = JSON.parse(await fs.readFile(matchesFile, "utf8"));
const board = JSON.parse(await fs.readFile(boardFile, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
const priorityIds = new Set(priority.map(item => String(item.match_id)));
const selected = matches.filter(match => priorityIds.has(String(match.id)) && match.sport === "football");
const base = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams";
const leagueSlugs = new Map([
  ["English Premier League","eng.1"],["English Championship","eng.2"],
  ["Scottish Premiership","sco.1"],["German Bundesliga","ger.1"],
  ["Italian Serie A","ita.1"],["French Ligue 1","fra.1"],
  ["Spanish La Liga","esp.1"],["Dutch Eredivisie","ned.1"],
  ["Belgian Pro League","bel.1"],["UEFA Champions League","uefa.champions"],
  ["UEFA Europa League","uefa.europa"],["MLS","usa.1"],["Liga MX","mex.1"],
  ["Brazilian Serie A","bra.1"],["Argentine Primera División","arg.1"],
  ["Portuguese Primeira Liga","por.1"],["Turkish Süper Lig","tur.1"],
  ["Saudi Pro League","sau.1"]
]);
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teamIds = new Map();
const teamIdsByLeague = new Map();
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const selectedLeagues = [...new Set(selected.map(match => leagueSlugs.get(match.competition)).filter(Boolean))];
await Promise.all(selectedLeagues.map(async slug => {
  try {
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=500`, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const entries = payload.sports?.flatMap(sport => sport.leagues?.flatMap(league => league.teams || []) || [])
      || payload.teams || [];
    const lookup = new Map();
    for (const entry of entries) {
      const team = entry.team || entry;
      if (!team.id) continue;
      for (const name of [team.displayName, team.name, team.shortDisplayName, team.abbreviation]) {
        if (name) lookup.set(normalize(name), String(team.id));
      }
    }
    teamIdsByLeague.set(slug, lookup);
  } catch (error) {
    errors.push({ league: slug, message: String(error) });
    teamIdsByLeague.set(slug, new Map());
  }
}));
for (const match of selected) {
  const slug = leagueSlugs.get(match.competition);
  const lookup = teamIdsByLeague.get(slug) || new Map();
  const homeId = match.home_team_id || lookup.get(normalize(match.home));
  const awayId = match.away_team_id || lookup.get(normalize(match.away));
  if (homeId) { match.home_team_id = String(homeId); teamIds.set(String(homeId), match.home); }
  if (awayId) { match.away_team_id = String(awayId); teamIds.set(String(awayId), match.away); }
}
const cache = new Map();
const retrievedAt = new Date().toISOString();

function parseTeamResults(payload, teamId) {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const results = [];
  for (const event of events) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const targetName = normalize(payload.team?.displayName || payload.team?.name || "");
    const own = competitors.find(item => String(item.team?.id || item.id) === String(teamId))
      || competitors.find(item => targetName && normalize(item.team?.displayName || item.team?.name) === targetName);
    const opponent = competitors.find(item => item !== own);
    const scoreValue = competitor => Number(typeof competitor?.score === "object"
      ? (competitor.score.displayValue ?? competitor.score.value) : competitor?.score);
    const ownScore = scoreValue(own);
    const opponentScore = scoreValue(opponent);
    const date = new Date(competition?.date || event.date || "");
    if (!own || !opponent || !Number.isFinite(ownScore) ||
        !Number.isFinite(opponentScore) || !Number.isFinite(date.getTime())) continue;
    results.push({
      event_id: String(event.id || ""),
      date: date.toISOString(),
      competition: event.league?.name || competition?.name || null,
      opponent: opponent.team?.displayName || opponent.team?.name || "Adversaire non communiqué",
      venue: own.homeAway || null,
      goals_for: ownScore,
      goals_against: opponentScore,
      result: ownScore > opponentScore ? "W" : ownScore < opponentScore ? "L" : "D",
      source: "ESPN",
      source_url: `${base}/${teamId}/schedule`,
      verified_at: retrievedAt
    });
  }
  return results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
}

const teamEntries = [...teamIds.entries()];
for (let offset = 0; offset < teamEntries.length; offset += 8) {
  const batch = teamEntries.slice(offset, offset + 8);
  await Promise.all(batch.map(async ([teamId, teamName]) => {
    try {
      const response = await fetch(`${base}/${encodeURIComponent(teamId)}/schedule`, {
        headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      cache.set(teamId, parseTeamResults(payload, teamId));
    } catch (error) {
      errors.push({ team_id: teamId, team: teamName, message: String(error) });
      cache.set(teamId, []);
    }
  }));
}

function summarize(results) {
  const played = results.length;
  const wins = results.filter(item => item.result === "W").length;
  const draws = results.filter(item => item.result === "D").length;
  const losses = results.filter(item => item.result === "L").length;
  const goalsFor = results.reduce((sum, item) => sum + item.goals_for, 0);
  const goalsAgainst = results.reduce((sum, item) => sum + item.goals_against, 0);
  return {
    sample_size: played, wins, draws, losses,
    goals_for: goalsFor, goals_against: goalsAgainst,
    goal_difference: goalsFor - goalsAgainst,
    average_goals_for: played ? Number((goalsFor / played).toFixed(2)) : null,
    average_goals_against: played ? Number((goalsAgainst / played).toFixed(2)) : null,
    form: results.map(item => item.result).join("")
  };
}

let enriched = 0;
for (const match of matches) {
  if (!priorityIds.has(String(match.id)) || match.sport !== "football") continue;
  const homeId = match.home_team_id ? String(match.home_team_id) : null;
  const awayId = match.away_team_id ? String(match.away_team_id) : null;
  const homeResults = homeId ? (cache.get(homeId) || []) : [];
  const awayResults = awayId ? (cache.get(awayId) || []) : [];
  match.recent_results = [
    { team: match.home, team_id: homeId, results: homeResults, summary: summarize(homeResults) },
    { team: match.away, team_id: awayId, results: awayResults, summary: summarize(awayResults) }
  ];
  match.statistics = {
    scope: "10 derniers matchs terminés disponibles par équipe, toutes compétitions ESPN",
    home: summarize(homeResults),
    away: summarize(awayResults),
    comparison_status: homeResults.length && awayResults.length ? "partial_evidence" : "insufficient_sample",
    source: "ESPN",
    source_url: "https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/",
    verified_at: retrievedAt
  };
  match.analysis_evidence = {
    provider: "ESPN",
    retrieved_at: retrievedAt,
    home_schedule_url: homeId ? `${base}/${homeId}/schedule` : null,
    away_schedule_url: awayId ? `${base}/${awayId}/schedule` : null,
    errors: [homeId && !homeResults.length ? `Aucun résultat récent exploitable pour ${match.home}` : null,
      awayId && !awayResults.length ? `Aucun résultat récent exploitable pour ${match.away}` : null].filter(Boolean)
  };
  if (homeResults.length || awayResults.length) enriched++;
}

await fs.writeFile(matchesFile, JSON.stringify({
  ...input,
  matches,
  generated_at: retrievedAt,
  analysis_collection: {
    provider: "ESPN public team schedules",
    selected_matches: selected.length,
    enriched_matches: enriched,
    teams_requested: teamIds.size,
    team_schedule_errors: errors,
    retrieved_at: retrievedAt
  }
}, null, 2) + "\n");

console.log(`Priority analysis data: ${enriched}/${selected.length} fixtures enriched from ${teamIds.size} team schedules; ${errors.length} team schedule errors.`);

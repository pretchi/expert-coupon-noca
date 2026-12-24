import fs from "node:fs/promises";

const matchesFile = "data/matches.json";
const boardFile = "data/agent-board.json";
const input = JSON.parse(await fs.readFile(matchesFile, "utf8"));
const board = JSON.parse(await fs.readFile(boardFile, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
const priority = Array.isArray(board.priority_queue) ? board.priority_queue : [];
const priorityIds = new Set(priority.map(item => String(item.match_id)));
const selected = matches.filter(match => priorityIds.has(String(match.id)) && match.sport === "football");
const teamIds = new Map();

for (const match of selected) {
  if (match.home_team_id) teamIds.set(String(match.home_team_id), match.home);
  if (match.away_team_id) teamIds.set(String(match.away_team_id), match.away);
}

const base = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams";
const cache = new Map();
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const retrievedAt = new Date().toISOString();

function parseTeamResults(payload, teamId) {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const results = [];
  for (const event of events) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const own = competitors.find(item => String(item.team?.id) === String(teamId));
    const opponent = competitors.find(item => String(item.team?.id) !== String(teamId));
    const state = competition?.status?.type?.state || event.status?.type?.state;
    const ownScore = Number(own?.score);
    const opponentScore = Number(opponent?.score);
    const date = new Date(competition?.date || event.date || "");
    if (state !== "post" || !own || !opponent || !Number.isFinite(ownScore) ||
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

for (const [index, [teamId, teamName]] of [...teamIds.entries()].entries()) {
  if (index) await sleep(300);
  try {
    const response = await fetch(`${base}/${encodeURIComponent(teamId)}/schedule`, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    cache.set(teamId, parseTeamResults(payload, teamId));
  } catch (error) {
    errors.push({ team_id: teamId, team: teamName, message: String(error) });
    cache.set(teamId, []);
  }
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

import fs from "node:fs/promises";
import { readKnowledgeDatabase, writeKnowledgeDatabase } from "./knowledge-store.mjs";
import { readIndexedJson } from "./indexed-match-store.mjs";

const matchesPath = "data/matches.json";
const databasePath = "data/match-knowledge.json";
const registryPath = "data/source-registry.json";
const input = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
let sourceRegistry = { discovered_sources: [] };
try { sourceRegistry = JSON.parse(await fs.readFile(registryPath, "utf8")); } catch {}
let externalSports = { team_results: [], cricket_match_summaries: [], nfl_reference: { status: 'not_loaded' }, sources: {} };
try { externalSports = await readIndexedJson("data/external-sports-knowledge.json"); } catch {}
let archiveResearch = { generated_at: null, coverage: {}, teams: {} };
try { archiveResearch = JSON.parse(await fs.readFile("data/archive-research.json", "utf8")); } catch {}
let archiveIntelligence = { external_team_profiles: {}, external_cricket_matches: [], external_player_statistics: {}, external_reference_catalogue: {} };
try { archiveIntelligence = JSON.parse(await fs.readFile("data/archive-intelligence.json", "utf8")); } catch {}
let database = { version: 1, created_at: new Date().toISOString(), updated_at: null, fixtures: {}, teams: {}, results: {}, sources: {}, external_sports: {} };
try { database = { ...database, ...await readKnowledgeDatabase() }; } catch {}
const now = new Date().toISOString();
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const isHttpUrl = value => { try { const parsed = new URL(String(value || "")); return parsed.protocol === "http:" || parsed.protocol === "https:"; } catch { return false; } };
const resultCount = value => Array.isArray(value)
  ? value.reduce((sum, team) => sum + (team.results || []).length, 0) : 0;
const chooseRicher = (fresh, old, score) => {
  if (!fresh || (typeof fresh === "object" && !Object.keys(fresh).length)) return old ?? null;
  if (!old || (typeof old === "object" && !Object.keys(old).length)) return fresh;
  return score(fresh) >= score(old) ? fresh : old;
};
const chooseBasketballDossier = (fresh, old) => {
  if (fresh?.status === "available") return fresh;
  if (old?.status === "available") return old;
  return fresh || old || null;
};
const choosePrediction = (fresh, old) => {
  if (fresh?.status === "available") return fresh;
  if (old?.status === "available") return old;
  return fresh || old || null;
};
const addSource = (url, meta = {}) => {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return;
  let parsed; try { parsed = new URL(url); } catch { return; }
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const old = database.sources[domain] || { domain, urls: [], roles: [], sports: [], competitions: [], first_seen: now, observations: 0 };
  old.observations++;
  if (!old.urls.includes(url) && old.urls.length < 200) old.urls.push(url);
  for (const [key, value] of [["roles", meta.role], ["sports", meta.sport], ["competitions", meta.competition]]) {
    if (value && !old[key].includes(value)) old[key].push(value);
  }
  old.last_seen = now;
  old.last_verified = meta.verified_at || old.last_verified || null;
  database.sources[domain] = old;
};
const addResult = (team, opponent, result, match, side) => {
  if (!team || !opponent || !result || !Number.isFinite(Date.parse(result.date || ""))) return;
  const eventId = String(result.event_id || match.id || "");
  const key = [normalize(team), eventId, result.date].join("|");
  const old = database.results[key] || {};
  const sport = match.sport || result.sport || "unknown";
  const rawFor = result.score_for ?? result.goals_for ?? result.points_for ?? result.runs_for;
  const rawAgainst = result.score_against ?? result.goals_against ?? result.points_against ?? result.runs_against;
  const scoreFor = rawFor !== null && rawFor !== undefined && Number.isFinite(Number(rawFor)) ? Number(rawFor) : null;
  const scoreAgainst = rawAgainst !== null && rawAgainst !== undefined && Number.isFinite(Number(rawAgainst)) ? Number(rawAgainst) : null;
  const scoreUnit = sport === "football" ? "goals" : sport === "basketball" ? "points" : sport === "cricket" ? "runs" : "sport_score";
  database.results[key] = {
    ...old, id: key, event_id: eventId, date: result.date, sport,
    competition: result.competition || match.competition || null,
    team, opponent: result.opponent || opponent, side: result.venue || side || null,
    score_for: scoreFor, score_against: scoreAgainst, score_unit: scoreUnit,
    goals_for: sport === "football" ? scoreFor : null,
    goals_against: sport === "football" ? scoreAgainst : null,
    result: result.result || null, source: result.source || match.source || null,
    source_url: result.source_url || match.source_url || null,
    verified_at: result.verified_at || match.verified_at || now,
    last_seen: now
  };
  addSource(database.results[key].source_url, { role: "historical_results", sport: match.sport, competition: database.results[key].competition, verified_at: database.results[key].verified_at });
};
for (const match of matches) {
  const id = String(match.id || [normalize(match.home), normalize(match.away), match.date].join("|"));
  const old = database.fixtures[id] || {};
  const evidence = [...(old.evidence || [])];
  const candidateEvidence = [
    ...(match.source_records || []),
    ...(match.source_url ? [{ source: match.source, source_url: match.source_url, verified_at: match.verified_at }] : []),
    ...(match.analysis_evidence?.home_schedule_url ? [{ source: "ESPN", source_url: match.analysis_evidence.home_schedule_url, verified_at: match.analysis_evidence.retrieved_at }] : []),
    ...(match.analysis_evidence?.away_schedule_url ? [{ source: "ESPN", source_url: match.analysis_evidence.away_schedule_url, verified_at: match.analysis_evidence.retrieved_at }] : [])
  ];
  for (const item of candidateEvidence) {
    if (!item?.source_url) continue;
    const entry = { source: item.source || "unknown", url: item.source_url, verified_at: item.verified_at || match.verified_at || now };
    if (!evidence.some(x => x.url === entry.url && x.source === entry.source)) evidence.push(entry);
    addSource(entry.url, { role: "fixtures_and_match_analysis", sport: match.sport, competition: match.competition, verified_at: entry.verified_at });
  }
  database.fixtures[id] = {
    ...old, id, sport: match.sport || old.sport || "unknown",
    home: match.home || old.home || null, away: match.away || old.away || null,
    date: match.date || old.date || null, competition: match.competition || old.competition || null,
    status: match.status || old.status || "unknown", venue: match.venue || old.venue || null,
    countries: { home: match.home_country || null, away: match.away_country || null },
    team_ids: { home: match.home_team_id || null, away: match.away_team_id || null },
    sources: [...new Set([...(old.sources || []), ...(match.sources || []), ...(match.source ? [match.source] : [])])],
    evidence,
    // An empty refresh must never erase richer verified evidence already stored.
    recent_results: chooseRicher(match.recent_results, old.recent_results, resultCount),
    head_to_head: chooseRicher(match.head_to_head, old.head_to_head, value => Number(value.sample_size || value.matches?.length || 0)),
    statistics: chooseRicher(match.statistics, old.statistics, value =>
      Number(value.home?.sample_size || 0) + Number(value.away?.sample_size || 0)),
    analysis_evidence: chooseRicher(match.analysis_evidence, old.analysis_evidence, value =>
      Object.values(value).filter(item => item !== null && item !== undefined && item !== "").length),
    // Keep an existing valid dossier when a later refresh has less coverage.
    basketball_analysis: chooseBasketballDossier(match.basketball_analysis, old.basketball_analysis),
    prediction: choosePrediction(match.prediction, old.prediction),
    analysis: chooseRicher(match.analysis, old.analysis, value =>
      Object.values(value.comparison || {}).filter(item => item !== null && item !== undefined).length),
    first_seen: old.first_seen || now, last_seen: now,
    last_verified: match.verified_at || old.last_verified || null
  };
  for (const [side, name, opponent] of [["home", match.home, match.away], ["away", match.away, match.home]]) {
    if (!name) continue;
    const key = normalize(name);
    const team = database.teams[key] || { id: key, name, aliases: [], sports: [], competitions: [], first_seen: now, fixture_ids: [] };
    if (team.name !== name && !team.aliases.includes(name)) team.aliases.push(name);
    if (match.sport && !team.sports.includes(match.sport)) team.sports.push(match.sport);
    if (match.competition && !team.competitions.includes(match.competition)) team.competitions.push(match.competition);
    if (!team.fixture_ids.includes(id)) team.fixture_ids.push(id);
    team.last_seen = now;
    team.team_id = match[side + "_team_id"] || team.team_id || null;
    database.teams[key] = team;
  }
  for (const side of ["home", "away"]) {
    const section = (match.recent_results || []).find(item => normalize(item.team) === normalize(match[side])) ||
      (match.recent_results || []).find(item => item.team_id && String(item.team_id) === String(match[side + "_team_id"]));
    for (const result of section?.results || []) addResult(match[side], match[side === "home" ? "away" : "home"], result, match, side);
  }
  addSource(match.source_url, { role: "fixtures", sport: match.sport, competition: match.competition, verified_at: match.verified_at });
}
// Réinjecter dans la mémoire centrale les résultats archivés confirmés.
for (const profile of Object.values(archiveResearch.teams || {})) {
  const teamName = profile.name || profile.team || "";
  const profileSport = profile.sport || profile.sports?.[0] || "unknown";
  const teamKey = `${profileSport}:${normalize(teamName)}`;
  if (!teamKey) continue;
  const team = database.teams[teamKey] || {
    id: teamKey, name: teamName, sport: profileSport, aliases: [], sports: [profileSport], competitions: [],
    first_seen: now, fixture_ids: []
  };
  for (const sport of (profile.sports || [])) if (!team.sports.includes(sport)) team.sports.push(sport);
  for (const competition of (profile.competitions || [])) if (!team.competitions.includes(competition)) team.competitions.push(competition);
  team.archive_profile = {
    archive_matches: Number(profile.archive_matches || 0),
    confirmed_results: Number(profile.confirmed_results ?? profile.archive_matches ?? 0),
    wins: Number(profile.wins || 0), draws: Number(profile.draws || 0), losses: Number(profile.losses || 0),
    score_for: Number(profile.score_for ?? profile.goals_for ?? 0), score_against: Number(profile.score_against ?? profile.goals_against ?? 0),
    goals_for: profile.goals_for ?? null, goals_against: profile.goals_against ?? null,
    average_score_for: profile.average_score_for ?? profile.average_goals_for ?? null,
    average_score_against: profile.average_score_against ?? profile.average_goals_against ?? null,
    form_last_5: profile.form_last_5 || "",
    last_results: profile.last_results || []
  };
  team.last_archive_reviewed_at = archiveResearch.generated_at || now;
  database.teams[teamKey] = team;
  for (const result of (profile.last_results || [])) {
    if (!result?.event_id || !Number.isFinite(Date.parse(result.date || "")) ||
        !/^https?:\/\//i.test(result.source_url || "") ||
        !Number.isFinite(Date.parse(result.verified_at || "")) ||
        !["W", "D", "L"].includes(result.result) || !Number.isFinite(Number(result.score_for ?? result.goals_for)) || !Number.isFinite(Number(result.score_against ?? result.goals_against))) continue;
    const resultKey = [teamKey, String(result.event_id), result.date].join("|");
    database.results[resultKey] = {
      ...database.results[resultKey],
      id: resultKey, event_id: String(result.event_id), date: result.date,
      sport: result.sport || profile.sports?.[0] || "unknown",
      competition: result.competition || null, team: result.team || teamName,
      opponent: result.opponent || null, side: result.venue || null,
      score_for: Number(result.score_for ?? result.goals_for), score_against: Number(result.score_against ?? result.goals_against),
      goals_for: result.goals_for ?? null, goals_against: result.goals_against ?? null,
      score_unit: result.sport === "football" ? "goals" : "sport_score",
      result: result.result, source: result.source || "unknown",
      source_url: result.source_url, verified_at: result.verified_at || null,
      archived: true, license: result.license || null,
      halftime_goals_for: result.halftime_goals_for ?? null,
      halftime_goals_against: result.halftime_goals_against ?? null
    };
    addSource(result.source_url, {
      role: "verified_archived_results", sport: result.sport || profile.sports?.[0],
      competition: result.competition, verified_at: result.verified_at
    });
  }
}


database.archive_research = {
  generated_at: archiveResearch.generated_at || null,
  archive_generated_at: archiveResearch.archive?.generated_at || null,
  agent_id: archiveResearch.agent_id || "archive-research-agent",
  execution_mode: archiveResearch.execution_mode || "not_available",
  coverage: archiveResearch.coverage || {},
  sports: archiveResearch.sport_counts || archiveResearch.sports || {},
  source_counts: archiveResearch.source_counts || {},
  policy: archiveResearch.policy || []
};

for (const source of (sourceRegistry.discovered_sources || [])) {
  const urls = [...(source.example_urls || [])];
  if (!urls.length) continue;
  for (const url of urls) addSource(url, {
    role: (source.roles || []).join(", ") || "source_catalogue",
    sport: (source.sports || []).join(", ") || null,
    competition: (source.competitions || []).join(", ") || null,
    verified_at: source.last_verified || null
  });
  const record = database.sources[source.domain];
  if (record) {
    record.discovered_by = [...new Set([...(record.discovered_by || []), ...(source.discovered_by || [])])];
    record.status = source.status || "discovered_pending_review";
    record.endpoint_patterns = source.endpoint_patterns || [];
    record.notes = source.notes || [];
    record.last_seen = source.last_seen || record.last_seen;
  }
}
// Index results once instead of rescanning the entire history for every team.
const resultsByTeam = new Map();
const resultsByName = new Map();
for (const item of Object.values(database.results)) {
  const nameKey = normalize(item.team);
  if (!nameKey) continue;
  const sportKey = `${item.sport || "unknown"}|${nameKey}`;
  if (!resultsByTeam.has(sportKey)) resultsByTeam.set(sportKey, []);
  if (!resultsByName.has(nameKey)) resultsByName.set(nameKey, []);
  resultsByTeam.get(sportKey).push(item);
  resultsByName.get(nameKey).push(item);
}
for (const rows of resultsByTeam.values()) rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
for (const rows of resultsByName.values()) rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

for (const team of Object.values(database.teams)) {
  const teamNameKey = String(team.id).includes(":") ? String(team.id).slice(String(team.id).indexOf(":") + 1) : String(team.id);
  const teamSport = team.sport || null;
  const results = (teamSport ? resultsByTeam.get(`${teamSport}|${teamNameKey}`) : resultsByName.get(teamNameKey)) || [];
  team.results_count = results.length;
  team.last_results = results.slice(0, 20);
  const played = results.filter(item => ["W", "D", "L"].includes(item.result));
  team.form = played.slice(0, 10).map(item => item.result).join("");
  team.record_last_10 = {
    played: played.slice(0, 10).length,
    wins: played.slice(0, 10).filter(item => item.result === "W").length,
    draws: played.slice(0, 10).filter(item => item.result === "D").length,
    losses: played.slice(0, 10).filter(item => item.result === "L").length
  };
}

const basketballSlugFromUrl = value =>
  String(value || "").match(/\/sports\/basketball\/(nba|mens-college-basketball)\//i)?.[1] || null;
const basketballCompetitionSlugs = new Map([
  ["nba", "nba"],
  ["ncaa men s basketball", "mens-college-basketball"]
]);
// Discard legacy rows without a verifiable league path, or whose source league
// contradicts the competition of the fixture for which the row was retrieved.
const basketballResults = {};
// Re-key legacy rows into league-scoped identities instead of copying old keys.
// This preserves archived history without counting the same ESPN event twice.
for (const row of Object.values(database.sport_history?.basketball?.results || {})) {
  const sourceSlug = basketballSlugFromUrl(row.source_url);
  const fixtureSlug = basketballCompetitionSlugs.get(normalize(row.retrieved_for_competition || ""));
  if (!sourceSlug || (fixtureSlug && fixtureSlug !== sourceSlug)) continue;
  const teamNameKey = normalize(row.team);
  const date = String(row.date || "");
  if (!teamNameKey || !Number.isFinite(Date.parse(date))) continue;
  const eventId = String(row.event_id || ["basketball", date, teamNameKey, normalize(row.opponent)].join("|"));
  const teamKey = `${sourceSlug}|${teamNameKey}`;
  const resultKey = [teamKey, eventId, date].join("|");
  basketballResults[resultKey] = { ...row, id: resultKey, event_id: eventId, league_slug: sourceSlug };
}
let basketballFixturesWithAnalysis = 0;
for (const match of matches) {
  if (match.sport !== "basketball" || match.basketball_analysis?.status !== "available") continue;
  basketballFixturesWithAnalysis++;
  for (const side of ["home", "away"]) {
    const teamName = match[side];
    const teamSection = match.basketball_analysis?.[side];
    if (!teamName || !Array.isArray(teamSection?.recent_results)) continue;
    for (const item of teamSection.recent_results) {
      const resultDate = Date.parse(item.date || "");
      const fixtureDate = Date.parse(match.date || "");
      const pointsFor = item.points_for ?? item.score_for;
      const pointsAgainst = item.points_against ?? item.score_against;
      if (!Number.isFinite(resultDate) || !Number.isFinite(fixtureDate) || resultDate >= fixtureDate ||
          !Number.isFinite(Number(pointsFor)) || !Number.isFinite(Number(pointsAgainst)) ||
          Number(pointsFor) < 0 || Number(pointsAgainst) < 0 ||
          !["W", "L"].includes(item.result) || !isHttpUrl(item.source_url) ||
          !Number.isFinite(Date.parse(item.verified_at || ""))) continue;
      const opponent = item.opponent || (side === "home" ? match.away : match.home);
      const eventId = String(item.event_id || ["basketball", item.date, normalize(teamName), normalize(opponent)].join("|"));
      const leagueSlug = basketballSlugFromUrl(item.source_url);
      if (!leagueSlug) continue;
      const teamKey = `${leagueSlug}|${normalize(teamName)}`;
      const resultKey = [teamKey, eventId, item.date].join("|");
      const old = basketballResults[resultKey] || {};
      basketballResults[resultKey] = {
        ...old, id: resultKey, event_id: eventId, date: item.date, sport: "basketball", league_slug: leagueSlug,
        competition: item.competition || null, retrieved_for_competition: match.competition || null,
        team: teamName, team_id: match[side + "_team_id"] ? String(match[side + "_team_id"]) : null, opponent, side: item.venue || null,
        score_for: Number(pointsFor), score_against: Number(pointsAgainst), score_unit: "points",
        points_for: Number(pointsFor), points_against: Number(pointsAgainst),
        result: item.result, source: item.source || "ESPN", source_url: item.source_url,
        verified_at: item.verified_at, retrieved_for_fixture_id: String(match.id || ""),
        historical_sample_type: "recent_completed_team_schedule"
      };
      addSource(item.source_url, { role: "verified_basketball_recent_results", sport: "basketball", competition: item.competition || match.competition, verified_at: item.verified_at });
    }
  }
}
const basketballTeams = {};
for (const result of Object.values(basketballResults)) {
  const leagueSlug = result.league_slug || basketballSlugFromUrl(result.source_url);
  const teamNameKey = normalize(result.team);
  if (!leagueSlug || !teamNameKey) continue;
  const key = `${leagueSlug}|${teamNameKey}`;
  const profile = basketballTeams[key] || (basketballTeams[key] = {
    id: key, league_slug: leagueSlug, name: result.team, sport: "basketball", sports: ["basketball"],
    team_ids: [], competitions: [], source_urls: [], last_results: []
  });
  if (result.team_id && !profile.team_ids.includes(result.team_id)) profile.team_ids.push(result.team_id);
  if (result.competition && !profile.competitions.includes(result.competition)) profile.competitions.push(result.competition);
  if (result.source_url && !profile.source_urls.includes(result.source_url)) profile.source_urls.push(result.source_url);
  profile.last_results.push(result);
}
for (const profile of Object.values(basketballTeams)) {
  const rows = profile.last_results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  profile.sample_size = rows.length;
  profile.wins = rows.filter(row => row.result === "W").length;
  profile.losses = rows.filter(row => row.result === "L").length;
  profile.average_points_for = rows.length ? Number((rows.reduce((sum, row) => sum + row.points_for, 0) / rows.length).toFixed(2)) : null;
  profile.average_points_against = rows.length ? Number((rows.reduce((sum, row) => sum + row.points_against, 0) / rows.length).toFixed(2)) : null;
  profile.average_total_points = rows.length ? Number((rows.reduce((sum, row) => sum + row.points_for + row.points_against, 0) / rows.length).toFixed(2)) : null;
  profile.form_last_10 = rows.slice(0, 10).map(row => row.result).join("");
  profile.source_count = new Set(rows.map(row => row.source_url)).size;
  profile.last_results = rows.slice(0, 20);
  profile.home_sample = rows.filter(row => row.side === "home").length;
  profile.away_sample = rows.filter(row => row.side === "away").length;
}
database.sport_history = {
  ...(database.sport_history || {}),
  basketball: {
    generated_at: now,
    source: "ESPN completed team schedules",
    source_policy: "Recent verified results only; no bookmaker inputs; club basketball kept separate from national-team profiles.",
    fixtures_with_available_analysis: basketballFixturesWithAnalysis,
    teams: basketballTeams,
    results: basketballResults,
    coverage: {
      teams_profiled: Object.keys(basketballTeams).length,
      verified_team_results: Object.keys(basketballResults).length,
      source_domains: new Set(Object.values(basketballResults).map(row => {
        try { return new URL(row.source_url).hostname; } catch { return ""; }
      }).filter(Boolean)).size
    }
  },
  national_team_references: {
    source_file: "data/archive-intelligence.json",
    level: "national_team",
    profiles: Object.keys(archiveIntelligence.external_team_profiles || {}).length,
    sports: Object.keys(archiveIntelligence.external_reference_catalogue?.sports || {}),
    note: "Separate from club histories; use only for explicitly identified national-team fixtures."
  },
  cricket_references: {
    source_file: "data/archive-intelligence.json",
    matches: (archiveIntelligence.external_cricket_matches || []).length,
    note: "Cricsheet match summaries; filter by format and sample size before use."
  },
  american_football_player_references: {
    source_file: "data/archive-intelligence.json",
    rows: Number(archiveIntelligence.external_player_statistics?.rows || 0),
    note: "Player statistics only; not team match results."
  }
};
database.external_sports = {
  data_file: "data/external-sports-knowledge.json",
  generated_at: externalSports.generated_at || null,
  national_team_results: (externalSports.team_results || []).length,
  cricket_match_summaries: (externalSports.cricket_match_summaries || []).length,
  nfl_player_stats: (externalSports.nfl_player_stats || []).length,
  nfl_reference: externalSports.nfl_reference || { status: "not_loaded" },
  sources: externalSports.sources || {},
  policy: externalSports.policy || "Historical/reference only; verify match identity and date before use."
};
// Keep only the ten newest verified rows per team in the redundant global result indexes.
// Full source archives and compact team profiles remain available to the simulators.
const retainRecentPerTeam = (rows, limit = 10) => {
  const grouped = new Map();
  for (const row of Object.values(rows || {})) {
    const teamKey = [row.sport || "unknown", normalize(row.team), row.league_slug || ""].join("|");
    if (!teamKey || teamKey.endsWith("||")) continue;
    if (!grouped.has(teamKey)) grouped.set(teamKey, []);
    grouped.get(teamKey).push(row);
  }
  const kept = {};
  for (const group of grouped.values()) {
    group.sort((a, b) => Date.parse(b.date || "") - Date.parse(a.date || ""));
    for (const row of group.slice(0, limit)) kept[row.id || [row.sport, row.team, row.event_id, row.date].join("|")] = row;
  }
  return kept;
};
database.results = retainRecentPerTeam(database.results, 10);
if (database.sport_history?.basketball) {
  database.sport_history.basketball.results = retainRecentPerTeam(database.sport_history.basketball.results, 10);
  database.sport_history.basketball.coverage = {
    ...(database.sport_history.basketball.coverage || {}),
    retained_recent_team_results: Object.keys(database.sport_history.basketball.results).length,
    retention_per_team: 10
  };
}
database.updated_at = now;
database.stats = {
  fixtures: Object.keys(database.fixtures).length,
  teams: Object.keys(database.teams).length,
  historical_results: Object.keys(database.results).length,
  source_domains: Object.keys(database.sources).length,
  matches_processed_this_run: matches.length,
  verified_archived_results: Number(archiveResearch.coverage?.verified_finished || 0),
  external_national_team_results: (externalSports.team_results || []).length,
  external_cricket_matches: (externalSports.cricket_match_summaries || []).length,
  archived_teams_profiled: Object.keys(archiveResearch.teams || {}).length,
  basketball_historical_results: Object.keys(database.sport_history?.basketball?.results || {}).length,
  basketball_teams_profiled: Object.keys(basketballTeams).length,
  basketball_fixture_dossiers_available: Object.values(database.fixtures).filter(fixture =>
    fixture.sport === "basketball" && fixture.basketball_analysis?.status === "available"
  ).length,
  football_predictions_available: Object.values(database.fixtures).filter(fixture =>
    fixture.sport === "football" && fixture.prediction?.status === "available"
  ).length
};
await writeKnowledgeDatabase(database);
console.log("Sports knowledge base updated:", JSON.stringify(database.stats));

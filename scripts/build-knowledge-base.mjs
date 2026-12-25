import fs from "node:fs/promises";

const matchesPath = "data/matches.json";
const databasePath = "data/match-knowledge.json";
const registryPath = "data/source-registry.json";
const input = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
let sourceRegistry = { discovered_sources: [] };
try { sourceRegistry = JSON.parse(await fs.readFile(registryPath, "utf8")); } catch {}
let externalSports = { team_results: [], cricket_match_summaries: [], nfl_reference: { status: 'not_loaded' }, sources: {} };
try { externalSports = JSON.parse(await fs.readFile('data/external-sports-knowledge.json', 'utf8')); } catch {}
let archiveResearch = { generated_at: null, agent_id: "archive-research-agent", coverage: {}, sports: {}, teams: {}, head_to_head: {}, policy: [] };
try { archiveResearch = JSON.parse(await fs.readFile("data/archive-research.json", "utf8")); } catch {}
const archiveIntelligence = {
  agent: archiveResearch.agent_id || "archive-research-agent",
  generated_at: archiveResearch.generated_at || null,
  execution_mode: archiveResearch.execution_mode || "not_run",
  policy: archiveResearch.policy || [],
  quality: {
    archive_records_read: Number(archiveResearch.coverage?.archive_records_read || 0),
    confirmed_score_records: Number(archiveResearch.coverage?.verified_finished || archiveResearch.coverage?.confirmed_score_records || 0)
  },
  sports: archiveResearch.sports || {},
  head_to_head: archiveResearch.head_to_head || {},
  teams: Object.fromEntries(Object.entries(archiveResearch.teams || {}).map(([key, profile]) => [key, {
    ...profile,
    archived_matches: Number(profile.archive_matches || profile.archived_matches || 0),
    confirmed_results: Number(profile.confirmed_results || profile.archive_matches || 0),
    score_for: Number(profile.score_for ?? profile.goals_for ?? 0),
    score_against: Number(profile.score_against ?? profile.goals_against ?? 0),
    average_score_for: profile.average_score_for ?? profile.average_goals_for ?? null,
    average_score_against: profile.average_score_against ?? profile.average_goals_against ?? null,
    form_last_10: profile.form_last_10 || profile.form_last_5 || "",
    last_matches: (profile.last_results || profile.last_matches || []).map(row => ({
      ...row,
      event_id: row.event_id || row.match_id || "",
      side: row.side || row.venue || null,
      score_for: row.score_for ?? row.goals_for,
      score_against: row.score_against ?? row.goals_against,
      outcome: row.outcome || row.result || null
    }))
  }]))
};
let archiveResearch = { generated_at: null, coverage: {}, teams: {} };
try { archiveResearch = JSON.parse(await fs.readFile("data/archive-research.json", "utf8")); } catch {}
let database = { version: 1, created_at: new Date().toISOString(), updated_at: null, fixtures: {}, teams: {}, results: {}, sources: {}, external_sports: {} };
try { database = { ...database, ...JSON.parse(await fs.readFile(databasePath, "utf8")) }; } catch {}
const now = new Date().toISOString();
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const isHttpUrl = value => { try { const parsed = new URL(String(value || "")); return parsed.protocol === "http:" || parsed.protocol === "https:"; } catch { return false; } };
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
  database.results[key] = {
    ...old, id: key, event_id: eventId, date: result.date, sport: match.sport || "unknown",
    competition: result.competition || match.competition || null,
    team, opponent: result.opponent || opponent, side: result.venue || side || null,
    goals_for: Number.isFinite(Number(result.goals_for)) ? Number(result.goals_for) : null,
    goals_against: Number.isFinite(Number(result.goals_against)) ? Number(result.goals_against) : null,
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
    evidence, recent_results: match.recent_results || old.recent_results || [],
    head_to_head: match.head_to_head || old.head_to_head || null,
    statistics: match.statistics || old.statistics || null,
    analysis_evidence: match.analysis_evidence || old.analysis_evidence || null,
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
// Importer les profils et résultats vérifiés de l'agent interne des archives.
for (const [teamKey, profile] of Object.entries(archiveIntelligence.teams || {})) {
  const teamName = profile.name || teamKey;
  const team = database.teams[teamKey] || {
    id: teamKey, name: teamName, aliases: [], sports: [], competitions: [],
    first_seen: now, fixture_ids: []
  };
  for (const sport of profile.sports || []) if (!team.sports.includes(sport)) team.sports.push(sport);
  for (const competition of profile.competitions || []) if (!team.competitions.includes(competition)) team.competitions.push(competition);
  team.archive_profile = {
    archived_matches: Number(profile.archived_matches || profile.archive_matches || 0),
    confirmed_results: Number(profile.confirmed_results || profile.verified_matches || 0),
    wins: Number(profile.wins || 0), draws: Number(profile.draws || 0), losses: Number(profile.losses || 0),
    score_for: Number(profile.score_for ?? profile.goals_for ?? 0), score_against: Number(profile.score_against ?? profile.goals_against ?? 0),
    average_score_for: profile.average_score_for ?? profile.average_goals_for ?? null,
    average_score_against: profile.average_score_against ?? profile.average_goals_against ?? null,
    form_last_10: profile.form_last_10 || profile.form_last_5 || "",
    last_results: profile.last_matches || profile.last_results || []
  };
  team.last_archive_reviewed_at = archiveIntelligence.generated_at || now;
  database.teams[teamKey] = team;
  for (const result of profile.last_matches || profile.last_results || []) {
    if (!result?.event_id || !Number.isFinite(Date.parse(result.date || "")) ||
        !/^https?:\/\//i.test(result.source_url || "") ||
        !["W", "D", "L"].includes(result.outcome) ||
        !Number.isFinite(Number(result.score_for ?? result.goals_for)) || !Number.isFinite(Number(result.score_against ?? result.goals_against))) continue;
    const key = [teamKey, String(result.event_id), result.date].join("|");
    database.results[key] = {
      ...database.results[key],
      id: key, event_id: String(result.event_id), date: result.date,
      sport: result.sport || profile.sports?.[0] || "unknown",
      competition: result.competition || null, team: teamName,
      opponent: result.opponent || null, side: result.side || null,
      score_for: Number(result.score_for ?? result.goals_for), score_against: Number(result.score_against ?? result.goals_against),
      score_unit: result.sport === "football" ? "goals" : "sport_score",
      result: result.outcome, source: result.source || "unknown",
      source_url: result.source_url, verified_at: result.verified_at || null,
      archived: true
    };
    addSource(result.source_url, {
      role: "verified_archived_results", sport: result.sport || profile.sports?.[0],
      competition: result.competition, verified_at: result.verified_at
    });
  }
}
database.archive_intelligence = {
  generated_at: archiveIntelligence.generated_at || null,
  agent_id: archiveIntelligence.agent || "archive-research-agent",
  execution_mode: archiveIntelligence.execution_mode || "not_run",
  quality: archiveIntelligence.quality || {},
  sports: archiveIntelligence.sports || {},
  head_to_head: archiveIntelligence.head_to_head || {},
  policy: archiveIntelligence.policy || []
};

// Réinjecter dans la mémoire centrale les résultats archivés confirmés.
for (const profile of Object.values(archiveResearch.teams || {})) {
  const teamName = profile.name || profile.team || "";
  const teamKey = normalize(teamName);
  if (!teamKey) continue;
  const team = database.teams[teamKey] || {
    id: teamKey, name: teamName, aliases: [], sports: [], competitions: [],
    first_seen: now, fixture_ids: []
  };
  for (const sport of (profile.sports || [])) if (!team.sports.includes(sport)) team.sports.push(sport);
  for (const competition of (profile.competitions || [])) if (!team.competitions.includes(competition)) team.competitions.push(competition);
  team.archive_profile = {
    archive_matches: Number(profile.archive_matches || 0),
    wins: Number(profile.wins || 0), draws: Number(profile.draws || 0), losses: Number(profile.losses || 0),
    goals_for: Number(profile.goals_for || 0), goals_against: Number(profile.goals_against || 0),
    average_goals_for: profile.average_goals_for ?? null,
    average_goals_against: profile.average_goals_against ?? null,
    form_last_5: profile.form_last_5 || "",
    last_results: profile.last_results || []
  };
  team.last_archive_reviewed_at = archiveResearch.generated_at || now;
  database.teams[teamKey] = team;
  for (const result of (profile.last_results || [])) {
    if (!result?.event_id || !Number.isFinite(Date.parse(result.date || "")) ||
        !/^https?:\/\//i.test(result.source_url || "") ||
        !["W", "D", "L"].includes(result.result)) continue;
    const resultKey = [teamKey, String(result.event_id), result.date].join("|");
    database.results[resultKey] = {
      ...database.results[resultKey],
      id: resultKey, event_id: String(result.event_id), date: result.date,
      sport: result.sport || profile.sports?.[0] || "unknown",
      competition: result.competition || null, team: result.team || teamName,
      opponent: result.opponent || null, side: result.venue || null,
      goals_for: Number(result.goals_for), goals_against: Number(result.goals_against),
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
  agent_id: archiveResearch.agent_id || "archive-research-agent",
  execution_mode: archiveResearch.execution_mode || "not_available",
  coverage: archiveResearch.coverage || {}
};

// Injecter les résultats historiques issus exclusivement de l'agent d'archives vérifiées.
for (const [teamKey, profile] of Object.entries(archiveResearch.teams || {})) {
  const team = database.teams[teamKey] || {
    id: teamKey, name: profile.name || teamKey, aliases: [], sports: [], competitions: [],
    first_seen: now, fixture_ids: []
  };
  team.archive_matches = Number(profile.archive_matches || 0);
  team.archive_record = {
    wins: Number(profile.wins || 0), draws: Number(profile.draws || 0), losses: Number(profile.losses || 0),
    goals_for: Number(profile.goals_for || 0), goals_against: Number(profile.goals_against || 0),
    average_goals_for: profile.average_goals_for ?? null,
    average_goals_against: profile.average_goals_against ?? null,
    form_last_5: profile.form_last_5 || ""
  };
  for (const sport of profile.sports || []) if (!team.sports.includes(sport)) team.sports.push(sport);
  for (const competition of profile.competitions || []) if (!team.competitions.includes(competition)) team.competitions.push(competition);
  database.teams[teamKey] = team;
  for (const result of profile.last_results || []) {
    let validSource = false;
    try { const url = new URL(result.source_url || ""); validSource = (url.protocol === "http:" || url.protocol === "https:") && Number.isFinite(Date.parse(result.verified_at || "")); } catch {}
    if (!validSource || !Number.isFinite(Date.parse(result.date || "")) ||
        !Number.isFinite(Number(result.goals_for)) || !Number.isFinite(Number(result.goals_against))) continue;
    const eventId = String(result.event_id || "");
    const key = [teamKey, eventId, result.date].join("|");
    const old = database.results[key] || {};
    database.results[key] = {
      ...old, ...result, id: key, event_id: eventId, team: profile.name || result.team,
      side: result.venue || result.side || null, result: result.result || null,
      archived: true, last_seen: now
    };
    addSource(result.source_url, { role: "verified_archived_results", sport: result.sport,
      competition: result.competition, verified_at: result.verified_at });
  }
}
database.archive_research = {
  generated_at: archiveResearch.generated_at || null,
  archive_generated_at: archiveResearch.archive?.generated_at || null,
  coverage: archiveResearch.coverage || {},
  sports: archiveResearch.sports || {},
  source_counts: archiveResearch.source_counts || {},
  policy: archiveResearch.policy || "Only source-verified finished results; unconfirmed records excluded."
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
for (const team of Object.values(database.teams)) {
  const results = Object.values(database.results).filter(item => normalize(item.team) === team.id)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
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
database.updated_at = now;
database.stats = {
  fixtures: Object.keys(database.fixtures).length,
  teams: Object.keys(database.teams).length,
  historical_results: Object.keys(database.results).length,
  source_domains: Object.keys(database.sources).length,
  matches_processed_this_run: matches.length,
  verified_archived_results: Number(archiveResearch.coverage?.verified_finished || 0),
  verified_archived_results: Number(archiveIntelligence.quality?.confirmed_score_records || 0),
  external_national_team_results: (externalSports.team_results || []).length,
  external_cricket_matches: (externalSports.cricket_match_summaries || []).length,
  archived_teams_profiled: Object.keys(archiveIntelligence.teams || {}).length
};
await fs.writeFile(databasePath, JSON.stringify(database, null, 2) + "\n");
console.log("Sports knowledge base updated:", JSON.stringify(database.stats));

import { recoverAbandonedOpenLigaStatus } from "./openligadb-status.mjs";
import { assessOpenLigaCompetitionCoverage } from "./openligadb-coverage.mjs";
import fs from "node:fs/promises";

const API = "https://api.openligadb.de";
const now = new Date();
const currentSeason = now.getUTCFullYear();
const supportedSports = new Map([
  [1, "football"],
  [13, "basketball"]
]);
const excludedName = /test|dummy|spende|private|tipp|meine liga|selbsteinschaetzung/i;
const MAX_LEAGUE_REQUESTS = 12;
const REQUEST_SPACING_MS = 1100;
const MAX_RUN_MS = 150000;
const runStartedAt = Date.now();
const COLLECTION_SLOT_MS = 4 * 60 * 60 * 1000;
const collectionSlot = Math.floor(now.getTime() / COLLECTION_SLOT_MS);
const statusPath = "data/openligadb-status.json";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let previousStatus = {};
try { previousStatus = JSON.parse(await fs.readFile(statusPath, "utf8")); } catch {}
if (previousStatus.blocked_until_manual_review) {
  console.log("OpenLigaDB blocked until quota/access conditions are manually re-verified.");
  process.exit(0);
}
if (previousStatus.auto_reactivate_at && Date.parse(previousStatus.auto_reactivate_at) > now.getTime()) {
  console.log("OpenLigaDB rate-limit reset pending until " + previousStatus.auto_reactivate_at + ".");
  process.exit(0);
}
if (previousStatus.auto_reactivate_at && Date.parse(previousStatus.auto_reactivate_at) <= now.getTime()) {
  previousStatus.blocked_until_manual_review = false;
  delete previousStatus.auto_reactivate_at; delete previousStatus.block_reason;
}
if (previousStatus.last_attempt_slot === collectionSlot) {
  const recoveredStatus = recoverAbandonedOpenLigaStatus(previousStatus, now.getTime(), 150000);
  if (recoveredStatus) {
    await fs.writeFile(statusPath, JSON.stringify(recoveredStatus, null, 2) + "\n");
    console.warn("OpenLigaDB: abandoned request_started status recovered as failed; no extra request is sent in this slot.");
  } else {
    console.log("OpenLigaDB skipped: this four-hour collection slot has already used its request budget.");
  }
  process.exit(0);
}
let runStatus = {
  schema_version: 1,
  provider: "OpenLigaDB",
  last_attempt_slot: collectionSlot,
  last_attempt_at: now.toISOString(),
  state: "request_started",
  requests_made: 0,
  matches_retrieved: 0,
  blocked_until_manual_review: false
};
let failureHandlerActive = false;
const persistTerminalFailure = async error => {
  if (failureHandlerActive) return;
  failureHandlerActive = true;
  runStatus = {
    ...runStatus,
    state: "failed",
    error: String(error?.stack || error || "Unknown OpenLigaDB failure").slice(0, 500),
    completed_at: new Date().toISOString()
  };
  try {
    await fs.mkdir("data", { recursive: true });
    await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");
  } catch (writeError) {
    console.error("Could not persist OpenLigaDB terminal status:", String(writeError).slice(0, 240));
  }
  console.error("OpenLigaDB failed:", String(error).slice(0, 240));
  process.exitCode = 1;
};
process.on("uncaughtException", error => { void persistTerminalFailure(error); });
process.on("unhandledRejection", error => { void persistTerminalFailure(error); });
await fs.mkdir("data", { recursive: true });
await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");

async function getJson(path) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      accept: "application/json",
      "user-agent": "ExpertCoupon/1.0 (free public fixture collector; contact via GitHub)"
    },
    signal: AbortSignal.timeout(Math.max(1, Math.min(8000, MAX_RUN_MS - (Date.now() - runStartedAt))))
  });
  if (response.status === 429) throw new Error("OpenLigaDB HTTP 429; stop this source for this cycle without retry");
  if (!response.ok) throw new Error(`OpenLigaDB HTTP ${response.status} for ${path}`);
  return response.json();
}

let catalogue;
try {
  catalogue = await getJson("/getavailableleagues");
  runStatus.requests_made = 1;
} catch (error) {
  if (/HTTP 429/.test(String(error))) {
    runStatus.blocked_until_manual_review = false;
    runStatus.block_reason = "quota_or_rate_limit";
    runStatus.http_status = 429;
    runStatus.auto_reactivate_at = new Date(now.getTime() + 4 * 60 * 60 * 1000 + 5000).toISOString();
    runStatus.state = "failed";
    runStatus.completed_at = new Date().toISOString();
  } else {
    runStatus.state = "failed";
    runStatus.error = String(error).slice(0, 240);
    runStatus.completed_at = new Date().toISOString();
  }
  await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");
  console.warn("OpenLigaDB skipped safely:", String(error).slice(0, 180));
  process.exit(0);
}
if (!Array.isArray(catalogue)) throw new Error("OpenLigaDB league catalogue is not an array");
let currentMatchesPayload = { matches: [] };
try { currentMatchesPayload = JSON.parse(await fs.readFile("data/matches.json", "utf8")); } catch {}
let calendarPayload = { days: [] };
try { calendarPayload = JSON.parse(await fs.readFile("data/calendar.json", "utf8")); } catch {}
const coverageFixtures = [
  ...(Array.isArray(currentMatchesPayload.matches) ? currentMatchesPayload.matches : []),
  ...(Array.isArray(calendarPayload.days) ? calendarPayload.days.flatMap(day => Array.isArray(day.matches) ? day.matches : []) : [])
];
const requestedCompetitionCoverage = assessOpenLigaCompetitionCoverage(
  coverageFixtures,
  catalogue,
  now.getTime()
);

const selected = new Map();
for (const league of catalogue) {
  const sportId = Number(league.sport?.sportId);
  const sport = supportedSports.get(sportId);
  const season = Number(league.leagueSeason);
  const shortcut = String(league.leagueShortcut || "").trim();
  const name = String(league.leagueName || "").trim();
  if (!sport || !shortcut || !name || !Number.isInteger(season)) continue;
  if (![currentSeason, currentSeason - 1].includes(season) || excludedName.test(name)) continue;
  const key = `${shortcut}|${season}`;
  if (!selected.has(key)) selected.set(key, {
    leagueId: Number(league.leagueId),
    leagueName: name,
    leagueShortcut: shortcut,
    leagueSeason: season,
    sportId,
    sport
  });
}

// Do not let alphabetical rotation spend the 12-request budget on arbitrary
// user-created / regional leagues while missing major competitions. Rank known
// professional competitions first; keep the cap and request spacing unchanged.
const competitionPriority = league => {
  const name = String(league.leagueName || "").normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const shortcut = String(league.leagueShortcut || "").toLowerCase();
  if (/^(1 )?bundesliga$/.test(name) || shortcut === "bl1") return 1;
  if (/^2 bundesliga$/.test(name) || shortcut === "bl2") return 2;
  if (/^3 liga$/.test(name) || shortcut === "bl3") return 3;
  if (/dfb pokal|german cup/.test(name) || shortcut === "dfb") return 4;
  if (/premier league/.test(name) && /england|2026 2027/.test(name)) return 5;
  if (/champions league/.test(name)) return 6;
  if (/europa league/.test(name)) return 7;
  if (/serie a/.test(name)) return 8;
  if (/la liga|primera division/.test(name)) return 9;
  if (/ligue 1/.test(name)) return 10;
  if (/eredivisie/.test(name)) return 11;
  if (/pro league|jupiler/.test(name)) return 12;
  if (/primeira liga/.test(name)) return 13;
  if (/super lig/.test(name)) return 14;
  if (/mls|major league soccer/.test(name)) return 15;
  if (/liga mx/.test(name)) return 16;
  if (/serie b|2 bundesliga|segunda division|ligue 2/.test(name)) return 20;
  if (/nations league/.test(name)) return 30;
  if (/oberliga|regionalliga|kreisliga|bezirksliga|verbandsliga|landesliga|junior|youth|u[0-9]+|test|dummy|moisty|\bmb tl\b/.test(name)) return 500;
  return 100;
};
const allTargets = [...selected.values()].sort((a, b) =>
  competitionPriority(a) - competitionPriority(b) ||
  a.sport.localeCompare(b.sport) ||
  a.leagueName.localeCompare(b.leagueName)
);
// OpenLigaDB is a supplemental source: leave its budget unused rather than fill it with unknown / amateur competitions.
const targets = allTargets.filter(league => competitionPriority(league) < 30).slice(0, MAX_LEAGUE_REQUESTS);

const collected = [];
const failures = [];
const competitionCoverage = [];
let requestsMade = 1;
for (const [index, league] of targets.entries()) {
  if (Date.now() - runStartedAt >= MAX_RUN_MS) {
    failures.push({ league: league.leagueName, shortcut: league.leagueShortcut, season: league.leagueSeason, error: "OpenLigaDB overall timeout exceeded" });
    break;
  }
  if (index > 0) await sleep(REQUEST_SPACING_MS);
  try {
    const path = `/getmatchdata/${encodeURIComponent(league.leagueShortcut)}/${league.leagueSeason}`;
    const rows = await getJson(path);
    requestsMade++;
    if (!Array.isArray(rows)) throw new Error("Unexpected match payload");
    competitionCoverage.push({ name: league.leagueName, shortcut: league.leagueShortcut, season: league.leagueSeason, sport: league.sport, catalogue_verified: true, fixtures_returned: rows.length });
    for (const row of rows) {
      const home = row.team1?.teamName;
      const away = row.team2?.teamName;
      const rawDate = row.matchDateTimeUTC || row.matchDateTime;
      const date = new Date(rawDate || "");
      if (!row.matchID || !home || !away || !Number.isFinite(date.getTime())) continue;
      const fixtureYear = date.getUTCFullYear();
      const seasonYear = Number(league.leagueSeason);
      // Exclude corrupt/test timestamps (e.g. 1970) without excluding cross-year seasons.
      if (fixtureYear < 2000 || !Number.isInteger(seasonYear) || Math.abs(fixtureYear - seasonYear) > 1) continue;
      const finished = row.matchIsFinished === true;
      const status = finished ? "finished" : date.getTime() >= now.getTime() ? "upcoming" : "unknown";
      collected.push({
        id: `openligadb-${row.matchID}`,
        external_id: String(row.matchID),
        openligadb_match_id: row.matchID,
        sport: league.sport,
        home,
        away,
        date: date.toISOString(),
        competition: row.leagueName || league.leagueName,
        league_shortcut: row.leagueShortcut || league.leagueShortcut,
        league_season: Number(row.leagueSeason || league.leagueSeason),
        round: row.group?.groupName || null,
        status,
        venue: row.location?.locationName || null,
        home_team_id: row.team1?.teamId || null,
        away_team_id: row.team2?.teamId || null,
        home_team_short_name: row.team1?.shortName || null,
        away_team_short_name: row.team2?.shortName || null,
        home_team_tla: row.team1?.tla || null,
        away_team_tla: row.team2?.tla || null,
        match_is_finished: finished,
        openligadb_results: Array.isArray(row.matchResults) ? row.matchResults : [],
        openligadb_goals: Array.isArray(row.goals) ? row.goals : [],
        source: "OpenLigaDB",
        sources: ["OpenLigaDB"],
        source_url: `${API}/getmatchdata/${encodeURIComponent(league.leagueShortcut)}/${league.leagueSeason}`,
        source_records: [{
          source: "OpenLigaDB",
          source_url: `${API}/getmatchdata/${encodeURIComponent(league.leagueShortcut)}/${league.leagueSeason}`,
          verified_at: now.toISOString(),
          external_id: String(row.matchID),
          license: "ODbL-1.0"
        }],
        verified_at: now.toISOString()
      });
    }
  } catch (error) {
    failures.push({ league: league.leagueName, shortcut: league.leagueShortcut, season: league.leagueSeason, error: String(error) });
    if (/HTTP 429/.test(String(error))) {
      runStatus.blocked_until_manual_review = false;
      runStatus.block_reason = "quota_or_rate_limit";
      runStatus.http_status = 429;
      runStatus.auto_reactivate_at = new Date(now.getTime() + 4 * 60 * 60 * 1000 + 5000).toISOString();
      runStatus.state = "quota_wait";
    }
    console.warn(`OpenLigaDB skipped ${league.leagueName}: ${error}`);
    break; // One failed request disables this API for the rest of the current cycle.
  }
}

// Retain verified historical match results across rotating competition cycles.
let previousSnapshot = { matches: [] };
try { previousSnapshot = JSON.parse(await fs.readFile("data/openligadb-data.json", "utf8")); } catch {}
const historyCutoff = now.getTime() - 3 * 365 * 86400000;
const retainedById = new Map();
for (const row of [...(Array.isArray(previousSnapshot.matches) ? previousSnapshot.matches : []), ...collected]) {
  const timestamp = Date.parse(row.date || "");
  if (!row.match_is_finished || !Number.isFinite(timestamp) || timestamp < historyCutoff) continue;
  const key = String(row.openligadb_match_id || row.external_id || row.id || "");
  if (!key) continue;
  retainedById.set(key, row);
}
const retainedHistory = [...retainedById.values()]
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  .slice(-25000);

const snapshot = {
  provider: "OpenLigaDB",
  api: API,
  attribution: "Data from OpenLigaDB (www.openligadb.de), licensed under ODbL 1.0",
  license: "ODbL-1.0",
  generated_at: now.toISOString(),
  catalogue_count: catalogue.length,
  supported_catalogue_count: catalogue.filter(item => supportedSports.has(Number(item.sport?.sportId))).length,
  selected_competitions: targets,
  requests_made: requestsMade,
  competition_limit_per_run: MAX_LEAGUE_REQUESTS,
  total_request_limit_per_run: targets.length + 1,
  collection_slot: collectionSlot,
  matches_count: collected.length,
  current_cycle_matches: collected.length,
  retained_finished_history: retainedHistory.length,
  history_retention_years: 3,
  matches: [...retainedHistory, ...collected.filter(row => !row.match_is_finished)],
  failures
};
await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/openligadb-data.json", JSON.stringify(snapshot, null, 2) + "\n");
runStatus = {
  ...runStatus,
  state: failures.length ? "failed" : "completed",
  requests_made: requestsMade,
  competitions_selected: targets.length,
  matches_retrieved: collected.length,
  failures: failures.length,
  completed_at: new Date().toISOString()
};
await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");

const current = currentMatchesPayload;
const matches = Array.isArray(current.matches) ? current.matches : [];
const normalize = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
let added = 0, enriched = 0;
for (const incoming of collected) {
  const incomingTime = Date.parse(incoming.date);
  const existing = matches.find(item => {
    const hasSameId = String(item.id || "") === incoming.id ||
      (item.source_records || []).some(record => record.source === "OpenLigaDB" && String(record.external_id) === incoming.external_id);
    if (hasSameId) return true;
    const sameTeams = normalize(item.home) === normalize(incoming.home) && normalize(item.away) === normalize(incoming.away);
    const existingTime = Date.parse(item.date || "");
    return sameTeams && Number.isFinite(existingTime) && Math.abs(existingTime - incomingTime) <= 36 * 60 * 60 * 1000;
  });
  if (!existing) {
    matches.push(incoming);
    added++;
    continue;
  }
  const records = [...(existing.source_records || []), ...incoming.source_records];
  existing.source_records = [...new Map(records.map(record => [
    `${record.source}|${record.external_id || record.source_url || ""}`, record
  ])).values()];
  existing.sources = [...new Set([...(existing.sources || (existing.source ? [existing.source] : [])), "OpenLigaDB"])];
  existing.source_urls = [...new Set([...(existing.source_urls || []), incoming.source_url])];
  existing.openligadb_match_id = incoming.openligadb_match_id;
  existing.openligadb_results = incoming.openligadb_results;
  existing.openligadb_goals = incoming.openligadb_goals;
  existing.openligadb_round = incoming.round;
  existing.openligadb_season = incoming.league_season;
  existing.openligadb_team_ids = { home: incoming.home_team_id, away: incoming.away_team_id };
  existing.verified_at = [existing.verified_at, incoming.verified_at].filter(Boolean).sort().at(-1);
  enriched++;
}
current.matches = matches.sort((a, b) => Date.parse(a.date || 0) - Date.parse(b.date || 0));
current.count = matches.length;
current.generated_at = now.toISOString();
current.sources = [...new Set([...(current.sources || []), "OpenLigaDB"])];
current.openligadb_summary = {
  catalogue_count: catalogue.length,
  supported_catalogue_count: snapshot.supported_catalogue_count,
  competitions_requested: targets.length,
  matches_retrieved: collected.length,
  matches_added: added,
  existing_matches_enriched: enriched,
  failures: failures.length,
  attribution: snapshot.attribution,
  license: snapshot.license
};
await fs.writeFile("data/matches.json", JSON.stringify(current, null, 2) + "\n");
runStatus = {
  ...runStatus,
  state: failures.length ? "failed" : "completed",
  requests_made: requestsMade,
  competitions_selected: targets.length,
  matches_retrieved: collected.length,
  failures: failures.length,
  failure_details: failures.slice(0, 12),
  completed_at: new Date().toISOString(),
  duration_ms: Date.now() - runStartedAt,
  timeout_ms: MAX_RUN_MS,
  coverage_status: requestedCompetitionCoverage.length ? (requestedCompetitionCoverage.every(item => item.status === "covered") ? "verified" : "partial") : "no_upcoming_competitions_to_check",
  requested_competition_coverage: requestedCompetitionCoverage,
  covered_competitions: competitionCoverage
};
await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");
console.log(`OpenLigaDB: ${catalogue.length} leagues catalogued; ${targets.length} competitions requested; ${collected.length} matches retrieved; ${added} added; ${enriched} cross-source matches enriched; ${failures.length} errors.`);

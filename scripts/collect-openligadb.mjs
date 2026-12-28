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
  console.log("OpenLigaDB skipped: this four-hour collection slot has already used its request budget.");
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
await fs.mkdir("data", { recursive: true });
await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");

async function getJson(path) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      accept: "application/json",
      "user-agent": "ExpertCoupon/1.0 (free public fixture collector; contact via GitHub)"
    },
    signal: AbortSignal.timeout(8000)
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
    runStatus.state = "quota_wait";
  } else {
    runStatus.state = "skipped_for_this_cycle";
    runStatus.error = String(error).slice(0, 240);
  }
  await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");
  console.warn("OpenLigaDB skipped safely:", String(error).slice(0, 180));
  process.exit(0);
}
if (!Array.isArray(catalogue)) throw new Error("OpenLigaDB league catalogue is not an array");

const selected = new Map();
for (const league of catalogue) {
  const sportId = Number(league.sport?.sportId);
  const sport = supportedSports.get(sportId);
  const season = Number(league.leagueSeason);
  const shortcut = String(league.leagueShortcut || "").trim();
  const name = String(league.leagueName || "").trim();
  if (!sport || !shortcut || !name || !Number.isInteger(season)) continue;
  if (![currentSeason, currentSeason - 1].includes(season) || excludedName.test(name)) continue;
  // Keep only the newest available season for each competition; otherwise
  // old-season catalogue entries consume the small request budget.
  const key = shortcut.toLowerCase();
  const existing = selected.get(key);
  if (!existing || season > existing.leagueSeason) selected.set(key, {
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
    .replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const shortcut = String(league.leagueShortcut || "").toLowerCase();
  // Protect major German football and basketball competitions from being
  // pushed out by lower-priority catalogue entries under the 12-request cap.
  if (league.sport === "basketball") {
    if (["bbl","easycreditbbl","basketballbundesliga"].includes(shortcut) ||
        /basketball bundesliga|easycredit bbl|easycredit basketball bundesliga/.test(name)) return 4;
    if (["proa","pro-a","dbbl","dbbl1","dbbl2"].includes(shortcut) ||
        /basketball pro ?a|women.*basketball bundesliga|damen basketball bundesliga|dbbl/.test(name)) return 5;
    return 100;
  }
  // Stable shortcuts handle season suffixes and German spelling variants.
  if (shortcut === "bl1" || /1 fussball bundesliga|1 bundesliga/.test(name)) return 1;
  if (shortcut === "bl2" || /2 fussball bundesliga|2 bundesliga/.test(name)) return 2;
  if (shortcut === "bl3" || /3 fussball liga|3 liga/.test(name)) return 3;
  if (shortcut === "dfb" || /dfb pokal|german cup/.test(name)) return 4;
  if (shortcut === "ere" || /eredivisie/.test(name)) return 6;
  if (["fbl","ffb1","ffb2"].includes(shortcut) || /frauen.*bundesliga|womens bundesliga/.test(name)) return 7;
  if (/premier league/.test(name) && /england|2026 2027/.test(name)) return 7;
  if (/champions league/.test(name)) return 8;
  if (/europa league/.test(name)) return 9;
  if (/serie a/.test(name)) return 10;
  if (/la liga|primera division/.test(name)) return 11;
  if (/ligue 1/.test(name)) return 12;
  if (/pro league|jupiler/.test(name)) return 13;
  if (/primeira liga/.test(name)) return 14;
  if (/super lig/.test(name)) return 15;
  if (/mls|major league soccer/.test(name)) return 16;
  if (/liga mx/.test(name)) return 17;
  if (/serie b|segunda division|ligue 2/.test(name)) return 20;
  if (/nations league/.test(name)) return 30;
  if (/oberliga|regionalliga|kreisliga|bezirksliga|verbandsliga|landesliga|junior|youth|u[0-9]+|test|dummy|moisty|\\bmb tl\\b/.test(name)) return 500;
  return 100;
};
const countryForCompetition = league => {
  const shortcut = String(league.leagueShortcut || "").toLowerCase();
  const name = String(league.leagueName || "").normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
  if (["bl1","bl2","bl3","dfb","fbl","ffb1","ffb2","bbl","easycreditbbl","basketballbundesliga","proa","pro-a","dbbl","dbbl1","dbbl2"].includes(shortcut) ||
      /fussball bundesliga|dfb pokal|basketball bundesliga|easycredit bbl|basketball pro ?a|women.*basketball bundesliga|damen basketball bundesliga|dbbl/.test(name)) return "Germany";
  if (shortcut === "ere" || /eredivisie/.test(name)) return "Netherlands";
  return "";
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
let requestsMade = 1;
for (const [index, league] of targets.entries()) {
  if (index > 0) await sleep(REQUEST_SPACING_MS);
  try {
    const path = `/getmatchdata/${encodeURIComponent(league.leagueShortcut)}/${league.leagueSeason}`;
    const rows = await getJson(path);
    requestsMade++;
    if (!Array.isArray(rows)) throw new Error("Unexpected match payload");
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
      const country = countryForCompetition(league);
      collected.push({
        id: `openligadb-${row.matchID}`,
        external_id: String(row.matchID),
        openligadb_match_id: row.matchID,
        sport: league.sport,
        home,
        away,
        date: date.toISOString(),
        competition: row.leagueName || league.leagueName,
        ...(country ? { country } : {}),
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
  state: runStatus.blocked_until_manual_review ? "blocked_until_manual_review" : "completed",
  requests_made: requestsMade,
  competitions_selected: targets.length,
  matches_retrieved: collected.length,
  failures: failures.length,
  completed_at: new Date().toISOString()
};
await fs.writeFile(statusPath, JSON.stringify(runStatus, null, 2) + "\n");

let current = { matches: [] };
try { current = JSON.parse(await fs.readFile("data/matches.json", "utf8")); } catch {}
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

// Merge verified OpenLigaDB fixtures into the calendar competition catalogue.
const publicCataloguePath = "data/sportscore-football-competitions.json";
let publicCatalogue = { countries: [], competitions: [] };
try { publicCatalogue = JSON.parse(await fs.readFile(publicCataloguePath, "utf8")); } catch {}
let sportScoreSnapshot = { matches: [] };
try { sportScoreSnapshot = JSON.parse(await fs.readFile("data/sportscore-football-cache.json", "utf8")); } catch {}
const sportScoreRows = Array.isArray(sportScoreSnapshot.matches) ? sportScoreSnapshot.matches : [];
const publicCompetitions = new Map();
const addPublicFixture = (match, source) => {
  const country = String(match.country || "").trim();
  const competition = String(match.competition || "").trim();
  if (!country || !competition) return;
  const key = `${normalize(country)}|${normalize(competition)}`;
  const item = publicCompetitions.get(key) || {
    country, competition, fixture_count: 0,
    first_kickoff: match.date, last_kickoff: match.date,
    source, sources: [], verified: true
  };
  item.fixture_count++;
  if (Date.parse(match.date) < Date.parse(item.first_kickoff)) item.first_kickoff = match.date;
  if (Date.parse(match.date) > Date.parse(item.last_kickoff)) item.last_kickoff = match.date;
  item.sources = [...new Set([...(item.sources || []), source])];
  if (item.sources.length > 1) item.source = "Multiple verified sources";
  item.verified = true;
  publicCompetitions.set(key, item);
};
for (const match of sportScoreRows) addPublicFixture(match, "SportScore");
let catalogueAdded = 0;
for (const match of collected.filter(item => item.status === "upcoming" && item.country)) {
  const duplicate = sportScoreRows.some(other =>
    normalize(other.home) === normalize(match.home) &&
    normalize(other.away) === normalize(match.away) &&
    Number.isFinite(Date.parse(other.date || "")) &&
    Math.abs(Date.parse(other.date) - Date.parse(match.date)) <= 36 * 60 * 60 * 1000
  );
  if (duplicate) continue;
  addPublicFixture(match, "OpenLigaDB");
  catalogueAdded++;
}
publicCatalogue.competitions = [...publicCompetitions.values()]
  .sort((a,b) => a.country.localeCompare(b.country) || a.competition.localeCompare(b.competition));
const summaryCountries = ["Algeria","Scotland","Morocco","Germany","Netherlands"];
publicCatalogue.countries = summaryCountries.map(country => {
  const rows = publicCatalogue.competitions.filter(item => normalize(item.country) === normalize(country));
  return {
    country: country === "Netherlands" ? "Netherlands (Hollande)" : country,
    fixture_count: rows.reduce((sum,item) => sum + Number(item.fixture_count || 0), 0),
    competition_count: rows.length,
    status: rows.length ? "confirmed_upcoming_fixtures" : "no_confirmed_upcoming_fixtures",
    competitions: rows
  };
});
publicCatalogue.country_count = new Set(publicCatalogue.competitions.map(item => item.country)).size;
publicCatalogue.competition_count = publicCatalogue.competitions.length;
publicCatalogue.fixture_count = sportScoreRows.length + catalogueAdded;
publicCatalogue.generated_at = new Date().toISOString();
publicCatalogue.providers = ["SportScore","OpenLigaDB"];
await fs.writeFile(publicCataloguePath, JSON.stringify(publicCatalogue, null, 2) + "\n");

console.log(`OpenLigaDB: ${catalogue.length} leagues catalogued; ${targets.length} competitions requested; ${collected.length} matches retrieved; ${added} added; ${enriched} cross-source matches enriched; ${failures.length} errors.`);

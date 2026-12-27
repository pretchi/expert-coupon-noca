import fs from "node:fs/promises";
import { collectDiversifiedSources } from "./collect-diversified-sources.mjs";
import { sportScoreTennisResults } from "./collect-sportscore-tennis.mjs";

const SPORTAPI_ONLY = process.env.SPORTAPI_ONLY === "true";

const leagues = [
  { id: "4328", label: "English Premier League", expectedSport: "football" },
  { id: "4329", label: "English Championship", expectedSport: "football" },
  { id: "4330", label: "Scottish Premiership", expectedSport: "football" },
  { id: "4331", label: "German Bundesliga", expectedSport: "football" },
  { id: "4332", label: "Italian Serie A", expectedSport: "football" },
  { id: "4334", label: "French Ligue 1", expectedSport: "football" },
  { id: "4335", label: "Spanish La Liga", expectedSport: "football" },
  { id: "4337", label: "Dutch Eredivisie", expectedSport: "football" },
  { id: "4338", label: "Belgian Pro League", expectedSport: "football" },
  { id: "4480", label: "UEFA Champions League", expectedSport: "football" },
  { id: "4481", label: "UEFA Europa League", expectedSport: "football" },
  { id: "4753", label: "Algerian Ligue 1", expectedSport: "football" },
  { id: "5987", label: "Algerian League 2", expectedSport: "football" }
];
const api = "https://www.thesportsdb.com/api/v1/json/123";
const ROTATION_SLOT_MS = 4 * 60 * 60 * 1000;
const rotationSlot = Math.floor(Date.now() / ROTATION_SLOT_MS);
const THESPORTSDB_LEAGUES_PER_CYCLE = 8;
const thesportsdbOffset = (rotationSlot * THESPORTSDB_LEAGUES_PER_CYCLE) % leagues.length;
const thesportsdbLeaguesThisCycle = leagues.slice(thesportsdbOffset)
  .concat(leagues.slice(0, thesportsdbOffset))
  .slice(0, THESPORTSDB_LEAGUES_PER_CYCLE);
const thesportsdbStatusPath = "data/thesportsdb-status.json";
let thesportsdbStatus = {
  schema_version: 1,
  provider: "TheSportsDB",
  last_attempt_slot: null,
  requests_made: 0,
  blocked_until_manual_review: false
};
try { thesportsdbStatus = { ...thesportsdbStatus, ...JSON.parse(await fs.readFile(thesportsdbStatusPath, "utf8")) }; } catch {}
const thesportsdbManuallyBlocked = Boolean(thesportsdbStatus.blocked_until_manual_review);
const thesportsdbAlreadyUsedThisSlot = thesportsdbStatus.last_attempt_slot === rotationSlot;
const thesportsdbAttemptedThisRun = !SPORTAPI_ONLY && !thesportsdbManuallyBlocked && !thesportsdbAlreadyUsedThisSlot;
if (SPORTAPI_ONLY) {
  console.log("TheSportsDB fixture collection disabled: SportAPI.ai is the only active fixture API.");
} else if (thesportsdbManuallyBlocked) {
  console.log("TheSportsDB blocked until quota/access conditions are manually re-verified.");
} else if (thesportsdbAlreadyUsedThisSlot) {
  console.log("TheSportsDB skipped: this four-hour collection slot has already used its request budget.");
} else {
  thesportsdbStatus = {
    ...thesportsdbStatus,
    last_attempt_slot: rotationSlot,
    last_attempt_at: new Date().toISOString(),
    state: "request_started",
    requests_made: 0
  };
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(thesportsdbStatusPath, JSON.stringify(thesportsdbStatus, null, 2) + "\n");
}
const allowedSports = new Set(["football", "basketball", "tennis"]);
const sportAliases = new Map([
  ["soccer", "football"],
  ["football", "football"],
  ["basketball", "basketball"],
  ["tennis", "tennis"],
]);
const all = [];
const errors = [];
const skipped = [];
const isGenericTeamName = value => /^(tbd|tbc|tba|unknown|home team|away team|team [ab])$/i.test(String(value || "").trim());
let thesportsdbBlockedForCycle = !thesportsdbAttemptedThisRun;

function safeBadgeUrl(value, allowedHosts) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    return allowedHosts.some(allowed => host === allowed || host.endsWith("." + allowed)) ? url.href : null;
  } catch { return null; }
}

function espnTeamBadge(team) {
  const logos = Array.isArray(team?.logos) ? team.logos : [];
  const preferred = logos.find(item => Array.isArray(item.rel) && item.rel.some(rel => /default|full/i.test(rel)))
    || logos[0];
  return safeBadgeUrl(preferred?.href || team?.logo?.href || team?.logo, ["espncdn.com"]);
}

function parseEventDate(event) {
  if (event.strTimestamp) {
    const parsed = new Date(String(event.strTimestamp));
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  if (event.dateEvent && event.strTime) {
    const parsed = new Date(`${event.dateEvent}T${String(event.strTime).replace(/Z$/i, "")}Z`);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date(event.dateEvent || "");
}

function eventToMatch(event, league) {
  const sourceSport = String(event.strSport || "").trim().toLowerCase();
  const sport = sportAliases.get(sourceSport);
  if (!sport || !allowedSports.has(sport) || sport !== league.expectedSport) {
    skipped.push({
      id: event.idEvent || null,
      competition: event.strLeague || league.label,
      source_sport: event.strSport || null,
      expected_sport: league.expectedSport,
      reason: "Sport missing, unsupported, or inconsistent with configured league"
    });
    return null;
  }
  const date = parseEventDate(event);
  if (!event.strHomeTeam || !event.strAwayTeam || !Number.isFinite(date.getTime()) || !event.idEvent) {
    skipped.push({ id: event.idEvent || null, competition: league.label, reason: "Missing event ID, teams, or valid date" });
    return null;
  }
  const statusText = String(event.strStatus || "").toLowerCase();
  const status = /live|in.?progress|1st|2nd|quarter|inning/.test(statusText) ? "live"
    : /finished|final|full.?time|match.?finished/.test(statusText) ? "finished"
    : date > new Date() ? "upcoming" : "unknown";
  return {
    id: String(event.idEvent),
    sport,
    home: event.strHomeTeam,
    away: event.strAwayTeam,
    date: date.toISOString(),
    competition: event.strLeague || league.label,
    status,
    venue: event.strVenue || null,
    ...(safeBadgeUrl(event.strHomeTeamBadge, ["thesportsdb.com"]) ? { home_badge_url: safeBadgeUrl(event.strHomeTeamBadge, ["thesportsdb.com"]) } : {}),
    ...(safeBadgeUrl(event.strAwayTeamBadge, ["thesportsdb.com"]) ? { away_badge_url: safeBadgeUrl(event.strAwayTeamBadge, ["thesportsdb.com"]) } : {}),
    source: "TheSportsDB",
    source_url: "https://www.thesportsdb.com/",
    verified_at: new Date().toISOString()
  };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
for (const [index, league] of thesportsdbLeaguesThisCycle.entries()) {
  if (thesportsdbBlockedForCycle) break;
  // Space requests to respect the free source's rate limits.
  if (index > 0) await sleep(6500);
  let succeeded = false;
  for (let attempt = 0; attempt < 1 && !succeeded; attempt++) {
    try {
      thesportsdbStatus.requests_made = Number(thesportsdbStatus.requests_made || 0) + 1;
      await fs.writeFile(thesportsdbStatusPath, JSON.stringify(thesportsdbStatus, null, 2) + "\n");
      const response = await fetch(`${api}/eventsnextleague.php?id=${league.id}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(8000)
      });
      if (response.status === 429 || response.status >= 500) {
        thesportsdbBlockedForCycle = true;
        throw new Error(`HTTP ${response.status}; source paused for this collection cycle`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload.events)) {
        if (payload.events == null) {
          console.log(`No upcoming events returned for ${league.label}`);
          succeeded = true;
          break;
        }
        throw new Error("Unexpected events payload");
      }
      for (const event of payload.events) {
        const match = eventToMatch(event, league);
        if (match) all.push(match);
      }
      succeeded = true;
    } catch (error) {
      thesportsdbBlockedForCycle = true;
      const httpStatus = Number(String(error).match(/HTTP (\d+)/)?.[1] || 0);
      if ([401, 402, 403, 429].includes(httpStatus)) {
        thesportsdbStatus.blocked_until_manual_review = true;
        thesportsdbStatus.block_reason = httpStatus === 429 || httpStatus === 402
          ? "quota_or_billing_limit" : "authentication_or_access_error";
        thesportsdbStatus.http_status = httpStatus;
      }
      errors.push({ league: league.label, leagueId: league.id, message: String(error) });
      console.error(`Source error ${league.id} (${league.label}): ${error}`);
      break;
    }
  }
}
if (thesportsdbAttemptedThisRun) {
  thesportsdbStatus.state = thesportsdbStatus.blocked_until_manual_review
    ? "blocked_until_manual_review"
    : thesportsdbBlockedForCycle ? "skipped_for_this_cycle" : "completed";
  thesportsdbStatus.competitions_requested = thesportsdbLeaguesThisCycle.length;
  thesportsdbStatus.completed_at = new Date().toISOString();
  await fs.writeFile(thesportsdbStatusPath, JSON.stringify(thesportsdbStatus, null, 2) + "\n");
} else if (SPORTAPI_ONLY) {
  thesportsdbStatus.state = "disabled_sportapi_only";
  thesportsdbStatus.completed_at = new Date().toISOString();
  await fs.writeFile(thesportsdbStatusPath, JSON.stringify(thesportsdbStatus, null, 2) + "\n");
}

// Independent free source: ESPN public scoreboard API (no API key).
// Collect the current and next season's published fixtures, never odds or promotions.
const espnLeagues = [
  ["eng.1", "English Premier League"], ["eng.2", "English Championship"],
  ["sco.1", "Scottish Premiership"], ["ger.1", "German Bundesliga"],
  ["ita.1", "Italian Serie A"], ["fra.1", "French Ligue 1"],
  ["esp.1", "Spanish La Liga"], ["ned.1", "Dutch Eredivisie"],
  ["bel.1", "Belgian Pro League"], ["uefa.champions", "UEFA Champions League"],
  ["uefa.europa", "UEFA Europa League"], ["usa.1", "MLS"],
  ["mex.1", "Liga MX"], ["bra.1", "Brazilian Serie A"],
  ["arg.1", "Argentine Primera División"], ["por.1", "Portuguese Primeira Liga"],
  ["tur.1", "Turkish Süper Lig"], ["ksa.1", "Saudi Pro League"],
  ["uefa.nations", "UEFA Nations League"], ["fifa.world", "FIFA World Cup"]
];
const espnBase = "https://site.api.espn.com/apis/site/v2/sports/soccer";
// ESPN's public scoreboard has no API-key quota. Query every configured football league each cycle; rotating here silently hid 8 of 20 competitions for four hours.
const ESPN_FOOTBALL_LEAGUES_PER_CYCLE = espnLeagues.length;
const espnLeagueOffset = (rotationSlot * ESPN_FOOTBALL_LEAGUES_PER_CYCLE) % espnLeagues.length;
const espnLeaguesThisCycle = espnLeagues.slice(espnLeagueOffset).concat(espnLeagues.slice(0, espnLeagueOffset)).slice(0, ESPN_FOOTBALL_LEAGUES_PER_CYCLE);
const now = new Date();
const dateStart = now.toISOString().slice(0, 10).replaceAll("-", "");
const future = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
const dateEnd = future.toISOString().slice(0, 10).replaceAll("-", "");
const espnStatusPath = "data/espn-status.json";
const ESPN_COOLDOWN_MS = 4 * 60 * 60 * 1000;
let espnStatus = { provider: "ESPN", state: "ready", auto_reactivate_at: null, requests_made: 0 };
try { espnStatus = { ...espnStatus, ...JSON.parse(await fs.readFile(espnStatusPath, "utf8")) }; } catch {}
let espnPaused = SPORTAPI_ONLY || Boolean(espnStatus.auto_reactivate_at && Date.parse(espnStatus.auto_reactivate_at) > Date.now());
if (SPORTAPI_ONLY) {
  espnStatus.state = "disabled_sportapi_only";
  espnStatus.auto_reactivate_at = null;
  console.log("ESPN fixture scoreboards disabled; separate team-logo directory enrichment remains active.");
} else if (espnPaused) {
  console.log(`ESPN temporarily paused until ${espnStatus.auto_reactivate_at}; cached fixtures remain available.`);
} else {
  espnStatus = { ...espnStatus, state: "collecting", auto_reactivate_at: null, last_attempt_at: new Date().toISOString(), requests_made: 0 };
}
async function pauseEspn(reason, httpStatus = null) {
  if (espnPaused) return;
  espnPaused = true;
  const until = new Date(Date.now() + ESPN_COOLDOWN_MS).toISOString();
  espnStatus = { ...espnStatus, state: "temporarily_paused", reason: String(reason).slice(0, 240),
    http_status: httpStatus, auto_reactivate_at: until, paused_at: new Date().toISOString() };
  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(espnStatusPath, JSON.stringify(espnStatus, null, 2) + "\n");
  console.warn(`ESPN circuit breaker: source paused for four hours after ${reason}.`);
}
function isEspnServiceFailure(error) {
  const message = String(error);
  const status = Number(message.match(/HTTP (\d{3})/)?.[1] || 0);
  return status === 429 || status >= 500 || /fetch failed|network|timeout|timed out|aborterror|unexpected .*payload/i.test(message);
}
async function appendEspnEvents(events, label, slug) {
  for (const event of events || []) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const homeCompetitor = competitors.find(team => team.homeAway === "home");
    const awayCompetitor = competitors.find(team => team.homeAway === "away");
    const home = homeCompetitor?.team?.displayName;
    const away = awayCompetitor?.team?.displayName;
    const seasonRecord = competitor => {
      const records = Array.isArray(competitor?.records) ? competitor.records : [];
      return records.find(record => /total|overall|overall record/i.test(String(record.type || record.name || "")))?.summary
        || records[0]?.summary || null;
    };
    const date = new Date(competition?.date || event.date || "");
    if (!event.id || !home || !away || !Number.isFinite(date.getTime())) continue;
    const state = competition?.status?.type?.state || event.status?.type?.state;
    // Keep past-kickoff events only when ESPN explicitly confirms they are
    // in progress or finished. This moves started fixtures out of the
    // upcoming calendar and makes them available to the live/archive pipeline.
    if (date > future || (date < now && !["in", "post"].includes(state))) continue;
    all.push({
      id: `espn-${event.id}`, sport: "football", home, away,
      home_team_id: homeCompetitor?.team?.id || null,
      away_team_id: awayCompetitor?.team?.id || null,
      espn_home_team_id: homeCompetitor?.team?.id ? String(homeCompetitor.team.id) : null,
      espn_away_team_id: awayCompetitor?.team?.id ? String(awayCompetitor.team.id) : null,
      espn_home_logo: espnTeamBadge(homeCompetitor?.team),
      espn_away_logo: espnTeamBadge(awayCompetitor?.team),
      home_logo: espnTeamBadge(homeCompetitor?.team),
      away_logo: espnTeamBadge(awayCompetitor?.team),
      ...(espnTeamBadge(homeCompetitor?.team) ? { home_badge_url: espnTeamBadge(homeCompetitor?.team) } : {}),
      ...(espnTeamBadge(awayCompetitor?.team) ? { away_badge_url: espnTeamBadge(awayCompetitor?.team) } : {}),
      home_record: seasonRecord(homeCompetitor),
      away_record: seasonRecord(awayCompetitor),
      date: date.toISOString(),
      competition: event.league?.name || label,
      status: state === "in" ? "live" : state === "post" ? "finished" : "upcoming",
      venue: competition?.venue?.fullName || null,
      source: "ESPN",
      source_url: `https://www.espn.com/soccer/scoreboard/_/league/${slug}`,
      verified_at: new Date().toISOString()
    });
  }
}
for (const [index, [slug, label]] of espnLeaguesThisCycle.entries()) {
  if (espnPaused) break;
  if (index > 0) await sleep(1500);
  try {
    const baseUrl = `${espnBase}/${slug}/scoreboard?limit=500`;
    espnStatus.requests_made = Number(espnStatus.requests_made || 0) + 1;
    const response = await fetch(baseUrl, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-fixture-collector/1.0" },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error("Unexpected ESPN events payload");
    await appendEspnEvents(payload.events, label, slug);

    // ESPN publishes each league's official fixture calendar. Fetch every available
    // date in the rolling seven-day window for each selected competition.
    const calendar = payload.leagues?.[0]?.calendar;
    if (Array.isArray(calendar)) {
      const availableDays = [...new Set(calendar
        .map(value => String(value).slice(0, 10).replaceAll("-", ""))
        .filter(value => /^\d{8}$/.test(value) && value >= dateStart && value <= dateEnd))]
        .sort();
      const daysPerCycle = Math.min(7, availableDays.length);
      const dayOffset = availableDays.length ? (rotationSlot * daysPerCycle) % availableDays.length : 0;
      const rotatedDays = availableDays.slice(dayOffset).concat(availableDays.slice(0, dayOffset));
      const upcomingDays = rotatedDays.slice(0, daysPerCycle);
      for (const day of upcomingDays) {
        await sleep(1500);
        try {
          espnStatus.requests_made = Number(espnStatus.requests_made || 0) + 1;
          const dayResponse = await fetch(`${espnBase}/${slug}/scoreboard?dates=${day}&limit=500`, {
            headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-fixture-collector/1.0" },
            signal: AbortSignal.timeout(8000)
          });
          if (!dayResponse.ok) throw new Error(`HTTP ${dayResponse.status}`);
          const dayPayload = await dayResponse.json();
          if (Array.isArray(dayPayload.events)) await appendEspnEvents(dayPayload.events, label, slug);
        } catch (dayError) {
          console.warn(`ESPN calendar day error ${slug} ${day}: ${dayError}`);
          if (isEspnServiceFailure(dayError)) await pauseEspn(dayError, Number(String(dayError).match(/HTTP (\d{3})/)?.[1] || 0) || null);
          if (espnPaused) break;
        }
      }
    }
  } catch (error) {
    errors.push({ league: label, source: "ESPN", leagueId: slug, message: String(error) });
    console.warn(`ESPN source error ${slug} (${label}): ${error}`);
    if (isEspnServiceFailure(error)) await pauseEspn(error, Number(String(error).match(/HTTP (\d{3})/)?.[1] || 0) || null);
  }
}


// Additional ESPN public scoreboards: basketball only; tennis is paused.
// These are fixture-only records; no odds or promotional data are requested.
const additionalEspnLeagues = [
  { sport: "basketball", slug: "nba", label: "NBA" },
  { sport: "basketball", slug: "mens-college-basketball", label: "NCAA Men's Basketball" },
];
const additionalSportCounts = Object.fromEntries(additionalEspnLeagues.map(league => [league.slug, 0]));
// Keep explicit rejection counters so an empty sport is diagnosable rather than silently unexplained.
const additionalSportDiagnostics = Object.fromEntries(additionalEspnLeagues.map(league => [league.slug, {
  events_seen: 0, groupings_seen: 0, competitions_seen: 0,
  rejected_missing_id_or_players: 0, rejected_generic_team_names: 0, rejected_invalid_date: 0,
  rejected_outside_collection_window: 0, fixtures_accepted: 0
}]));
async function appendAdditionalSportEvents(events, league) {
  const diagnostics = additionalSportDiagnostics[league.slug];
  const rows = [];
  for (const event of events || []) {
    diagnostics.events_seen++;
    if (league.sport === "tennis") {
      const groupings = Array.isArray(event.groupings) ? event.groupings : [];
      diagnostics.groupings_seen += groupings.length;
      for (const grouping of groupings) {
        for (const competition of grouping.competitions || []) {
          diagnostics.competitions_seen++;
          rows.push({ event, competition, division: grouping.grouping?.displayName || null });
        }
      }
    } else {
      const competition = event.competitions?.[0] || null;
      if (competition) diagnostics.competitions_seen++;
      rows.push({ event, competition, division: null });
    }
  }
  for (const row of rows) {
    const { event, competition, division } = row;
    const competitors = competition?.competitors || [];
    const first = competitors.find(item => item.homeAway === "home") || competitors[0];
    const second = competitors.find(item => item.homeAway === "away") || competitors[1];
    const competitorName = item => item?.team?.displayName || item?.athlete?.displayName
      || item?.displayName || item?.name || null;
    const home = competitorName(first), away = competitorName(second);
    if (isGenericTeamName(home) || isGenericTeamName(away)) {
      diagnostics.rejected_generic_team_names++;
      skipped.push({ id: event.id || null, sport: league.sport, competition: event.league?.name || league.label,
        reason: "Generic placeholder team name; excluded from active fixtures." });
      continue;
    }
    const date = new Date(competition?.date || competition?.startDate || event.date || "");
    const externalId = league.sport === "tennis" ? competition?.id : event.id;
    if (!externalId || !home || !away) {
      diagnostics.rejected_missing_id_or_players++;
      continue;
    }
    if (!Number.isFinite(date.getTime())) {
      diagnostics.rejected_invalid_date++;
      continue;
    }
    const state = competition?.status?.type?.state || event.status?.type?.state;
    // Do not discard a match just because kickoff has passed: retain it when
    // ESPN explicitly reports "in" (live) or "post" (finished). The archive
    // job handles finished fixtures; unconfirmed old fixtures remain guarded.
    if (date > future || (date < now && !["in", "post"].includes(state))) {
      diagnostics.rejected_outside_collection_window++;
      continue;
    }
    const tournament = league.sport === "tennis" ? (event.name || league.label) : null;
    const competitionName = league.sport === "tennis"
      ? [tournament, division].filter(Boolean).join(" — ")
      : (event.league?.name || league.label);
    all.push({
      id: `espn-${league.sport}-${externalId}`,
      sport: league.sport,
      home, away,
      home_team_id: first?.team?.id || first?.athlete?.id || first?.id || null,
      away_team_id: second?.team?.id || second?.athlete?.id || second?.id || null,
      espn_home_team_id: first?.team?.id ? String(first.team.id) : null,
      espn_away_team_id: second?.team?.id ? String(second.team.id) : null,
      espn_home_logo: espnTeamBadge(first?.team),
      espn_away_logo: espnTeamBadge(second?.team),
      home_logo: espnTeamBadge(first?.team),
      away_logo: espnTeamBadge(second?.team),
      ...(espnTeamBadge(first?.team) ? { home_badge_url: espnTeamBadge(first?.team) } : {}),
      ...(espnTeamBadge(second?.team) ? { away_badge_url: espnTeamBadge(second?.team) } : {}),
      date: date.toISOString(),
      competition: competitionName,
      round: competition?.round?.displayName || null,
      status: state === "in" ? "live" : state === "post" ? "finished" : "upcoming",
      venue: competition?.venue?.fullName || null,
      source: "ESPN",
      source_url: `https://www.espn.com/${league.sport}/scoreboard/_/league/${league.slug}`,
      verified_at: new Date().toISOString()
    });
    additionalSportCounts[league.slug]++;
    diagnostics.fixtures_accepted++;
  }
}
for (const league of additionalEspnLeagues) {
  if (espnPaused) break;
  try {
    const groupsParam = league.slug === "mens-college-basketball" ? "&groups=50" : "";
    const endpoint = `https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/scoreboard?limit=500${groupsParam}`;
    espnStatus.requests_made = Number(espnStatus.requests_made || 0) + 1;
    const response = await fetch(endpoint, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-fixture-collector/1.0" },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error("Unexpected ESPN payload");
    await appendAdditionalSportEvents(payload.events, league);
    const calendar = payload.leagues?.[0]?.calendar;
    if (Array.isArray(calendar)) {
      const availableDays = [...new Set(calendar
        .map(value => String(value).slice(0, 10).replaceAll("-", ""))
        .filter(value => /^\d{8}$/.test(value) && value >= dateStart && value <= dateEnd))]
        .sort();
      const daysPerCycle = Math.min(7, availableDays.length);
      const dayOffset = availableDays.length ? (rotationSlot * daysPerCycle) % availableDays.length : 0;
      const rotatedDays = availableDays.slice(dayOffset).concat(availableDays.slice(0, dayOffset));
      const days = rotatedDays.slice(0, daysPerCycle);
      for (const day of days) {
        await sleep(1500);
        try {
          espnStatus.requests_made = Number(espnStatus.requests_made || 0) + 1;
          const dayResponse = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/scoreboard?dates=${day}&limit=500${groupsParam}`, {
            headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-fixture-collector/1.0" },
            signal: AbortSignal.timeout(8000)
          });
          if (!dayResponse.ok) throw new Error(`HTTP ${dayResponse.status}`);
          const dayPayload = await dayResponse.json();
          if (Array.isArray(dayPayload.events)) await appendAdditionalSportEvents(dayPayload.events, league);
        } catch (dayError) {
          console.warn(`ESPN ${league.sport} calendar day error ${league.slug} ${day}: ${dayError}`);
          if (isEspnServiceFailure(dayError)) await pauseEspn(dayError, Number(String(dayError).match(/HTTP (\d{3})/)?.[1] || 0) || null);
          if (espnPaused) break;
        }
      }
    }
  } catch (error) {
    errors.push({ league: league.label, source: "ESPN", sport: league.sport, leagueId: league.slug, message: String(error) });
    console.warn(`ESPN additional sport error ${league.slug} (${league.label}): ${error}`);
    if (isEspnServiceFailure(error)) await pauseEspn(error, Number(String(error).match(/HTTP (\d{3})/)?.[1] || 0) || null);
  }
}

 
if (SPORTAPI_ONLY) {
  espnStatus.state = "disabled_sportapi_only";
  espnStatus.auto_reactivate_at = null;
} else if (!espnPaused) {
  espnStatus.state = "completed";
  espnStatus.last_success_at = new Date().toISOString();
  espnStatus.auto_reactivate_at = null;
} else if (espnStatus.state !== "temporarily_paused") {
  espnStatus.state = "temporarily_paused";
}
espnStatus.completed_at = new Date().toISOString();
await fs.mkdir("data", { recursive: true });
await fs.writeFile(espnStatusPath, JSON.stringify(espnStatus, null, 2) + "\n");

 // Cricket is paused: no active fixture requests are made for this sport.
let cricketSeriesChecked = 0;
let cricketFixturesCollected = 0;

// Cross-checked LFP fixture notices for Algeria. These are factual schedule
 // overrides, retained only while kickoff is still in the future.
 const algerianSourceA = "https://mediafootdz.dz/ligue-1-mobilis-usma-mca-le-derby-algerois-officiellement-fixe-voici-le-programme-complet-des-matchs-en-retard/";
 const algerianSourceB = "https://algerie-foot.com/fr/la-ligue-professionnelle-fixe-les-dates/";
 const algerianScheduleVerifiedAt = "2026-12-24T13:52:00.000Z";
 const curatedAlgerianFixtures = [
   { id:"lfp-alg-2026-12-25-usma-mca", home:"USM Alger", away:"MC Alger", date:"2026-12-25T18:00:00+01:00", round:"Match en retard · 11e journée", venue:"Stade du 5-Juillet, Alger" },
   { id:"lfp-alg-2026-12-26-crb-oa", home:"CR Belouizdad", away:"Olympique Akbou", date:"2026-12-26T18:00:00+01:00", round:"Match en retard · 6e journée", venue:"Stade Nelson Mandela, Baraki" },
   { id:"lfp-alg-2026-12-29-crt-usma", home:"CR Témouchent", away:"USM Alger", date:"2026-12-29T17:45:00+01:00", round:"Match en retard · 12e journée" },
   { id:"lfp-alg-2026-12-29-mca-jss", home:"MC Alger", away:"JS Saoura", date:"2026-12-29T20:00:00+01:00", round:"Match en retard · 12e journée", venue:"Stade Ali La Pointe de Douéra" },
   { id:"lfp-alg-2026-12-30-crb-csc", home:"CR Belouizdad", away:"CS Constantine", date:"2026-12-30T20:00:00+01:00", round:"Match en retard · 11e journée", venue:"Stade Nelson Mandela, Baraki" }
 ].filter(fixture => Date.parse(fixture.date) > now.getTime() && Date.parse(fixture.date) <= future.getTime())
  .map(fixture => ({
    ...fixture,
    sport:"football",
    competition:"Algerian Ligue 1",
    status:"upcoming",
    source:"MediaFootDZ",
    sources:["MediaFootDZ","Algerie-foot.com"],
    source_url:algerianSourceA,
    source_urls:[algerianSourceA,algerianSourceB],
    source_records:[
      { source:"MediaFootDZ", source_url:algerianSourceA, verified_at:algerianScheduleVerifiedAt, external_id:"mediafootdz:"+fixture.id },
      { source:"Algerie-foot.com", source_url:algerianSourceB, verified_at:algerianScheduleVerifiedAt, external_id:"algerie-foot:"+fixture.id }
    ],
    verified_at:algerianScheduleVerifiedAt
  }));
 all.push(...curatedAlgerianFixtures);
 console.log(`Curated Algeria schedule: ${curatedAlgerianFixtures.length} cross-checked future fixtures added.`);

// Independent fixture diversification: timed fixtures, date-only corroboration,
// and separately stored season-level reference statistics.
const diversifiedFixtures = SPORTAPI_ONLY ? [] : await collectDiversifiedSources(all);
if (SPORTAPI_ONLY) console.log("Secondary fixture-provider requests disabled; SportAPI.ai remains the sole fixture API.");
all.push(...diversifiedFixtures);
all.push(...sportScoreTennisResults);

// SportScore supplies a date-based worldwide fixture calendar. Merge all
// verified upcoming/live fixtures, not only German teams or the live widget.
let sportScoreFootballMatches = [];
try {
  const sportScoreCache = JSON.parse(await fs.readFile("data/sportscore-football-cache.json", "utf8"));
  sportScoreFootballMatches = Array.isArray(sportScoreCache.matches) ? sportScoreCache.matches : [];
} catch {}
all.push(...sportScoreFootballMatches.map(match => ({
  ...match,
  sources: [...new Set([...(match.sources || []), "SportScore"])],
  source_records: [
    ...(match.source_records || []).filter(row => row.source !== "SportScore"),
    {
      source: "SportScore",
      source_url: "https://sportscore.com/",
      external_id: String(match.sportscore_match_id || match.id || ""),
      verified_at: match.verified_at || new Date().toISOString(),
      role: "global_football_fixtures",
      attribution: "Powered by SportScore"
    }
  ]
})));
console.log("SportScore global football fixtures merged:", sportScoreFootballMatches.length);


// Conservative aliases for known source naming differences. Avoid broad
// suffix stripping that could accidentally merge distinct clubs.
const teamAliases = new Map([
  ["royal charleroi sc", "charleroi"],
  ["sporting charleroi", "charleroi"],
  ["r charleroi sc", "charleroi"]
]);
function canonicalTeam(name) {
  const normalized = String(name).normalize("NFKD").toLowerCase()
    .replace(/ø/g, "o").replace(/ł/g, "l").replace(/æ/g, "ae").replace(/œ/g, "oe").replace(/ß/g, "ss")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return teamAliases.get(normalized) || normalized;
}
 // SportScore's free widget endpoint supplies recent tennis results, not a complete
 // future schedule. Attach only verified player history to matching future fixtures.
 const tennisHistory = sportScoreTennisResults.filter(match => match.sport === "tennis" && match.status === "finished");
 function tennisPlayerHistory(player) {
   return tennisHistory.filter(match =>
     canonicalTeam(match.home) === canonicalTeam(player) || canonicalTeam(match.away) === canonicalTeam(player)
   ).sort((a,b) => Date.parse(b.date) - Date.parse(a.date)).slice(0,5).map(match => {
     const isHome = canonicalTeam(match.home) === canonicalTeam(player);
     const opponent = isHome ? match.away : match.home;
     const ownScore = isHome ? match.home_score : match.away_score;
     const opponentScore = isHome ? match.away_score : match.home_score;
     const ownNumber = Number(ownScore), opponentNumber = Number(opponentScore);
     const result = ownScore !== null && ownScore !== undefined && opponentScore !== null && opponentScore !== undefined && Number.isFinite(ownNumber) && Number.isFinite(opponentNumber) && String(ownScore).trim() !== "" && String(opponentScore).trim() !== ""
       ? (ownNumber > opponentNumber ? "win" : ownNumber < opponentNumber ? "loss" : "draw") : "unknown";
     return {
       date: match.date, opponent, competition: match.competition,
       own_score: ownScore ?? null, opponent_score: opponentScore ?? null, result,
       sets: match.sportscore_match_data?.periods || match.sportscore_match_data?.sets || null,
       statistics: match.sportscore_match_data?.statistics || match.sportscore_match_data?.stats || null,
       point_by_point: match.sportscore_match_data?.point_by_point || null,
       events: match.sportscore_match_data?.events || null,
       source: "SportScore", source_url: "https://sportscore.com/",
       external_id: match.sportscore_match_id || match.id
     };
   });
 }
 for (const fixture of all) {
   const fixtureKickoff = Date.parse(fixture.date || "");
   if (String(fixture.sport || "").toLowerCase() !== "tennis" || !Number.isFinite(fixtureKickoff) || fixtureKickoff <= Date.now()) continue;
   const homeHistory = tennisPlayerHistory(fixture.home);
   const awayHistory = tennisPlayerHistory(fixture.away);
   if (!homeHistory.length && !awayHistory.length) continue;
   fixture.sportscore_player_form = {
     home: { player: fixture.home, matches: homeHistory, sample_size: homeHistory.length },
     away: { player: fixture.away, matches: awayHistory, sample_size: awayHistory.length }
   };
   fixture.sources = [...new Set([...(fixture.sources || []), ...(fixture.source ? [fixture.source] : []), "SportScore"])];
   fixture.source_records = [...(fixture.source_records || []), ...[...homeHistory, ...awayHistory].map(row => ({
     source: "SportScore", source_url: row.source_url, external_id: row.external_id,
     verified_at: new Date().toISOString(), role: "tennis_player_recent_results"
   }))];
 }
// Merge the weekly refresh with the current calendar. Daily archive automation
// removes completed/past fixtures; until then, previously collected fixtures survive.
let previousMatches = [];
try {
  const previous = JSON.parse(await fs.readFile("data/matches.json", "utf8"));
  if (Array.isArray(previous.matches)) {
    // Active collection is intentionally limited to football and basketball.
    // Keep other sports in their historical archives, but do not carry them
    // forward forever in the active fixtures calendar.
    previousMatches = previous.matches.filter(match => {
      const sport = String(match?.sport || "").trim().toLowerCase();
      if (allowedSports.has(sport)) return true;
      skipped.push({
        id: match?.id || null,
        sport: sport || "unknown",
        competition: match?.competition || null,
        reason: "Sport hors périmètre actif ; fiche écartée du calendrier actif, archives préservées."
      });
      return false;
    });
  }
} catch {}
// Central fixture manager: preserve provenance and merge records from independent
// providers instead of letting the last collector silently overwrite earlier data.
const unique = new Map();
const sourceNames = match => [...new Set([
  ...(Array.isArray(match.sources) ? match.sources : []),
  ...(match.source ? [match.source] : [])
].filter(Boolean))];
const competitionAliases = new Map([
  ["english league championship", "english championship"],
  ["scottish premier league", "scottish premiership"],
  ["ligue 1 mobilis", "algerian ligue 1"]
]);
const canonicalCompetition = value => {
  const normalized = String(value || "").normalize("NFKD")
    .replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return competitionAliases.get(normalized) || normalized;
};
const fixtureIdentity = match => [
  match.sport || "unknown", canonicalTeam(match.home), canonicalTeam(match.away),
  canonicalCompetition(match.competition)
].join("|");
function findExisting(match) {
  if (match.id) {
    for (const [key, item] of unique) {
      if (String(item.id) === String(match.id) && item.source === match.source) return key;
      if ((item.source_records || []).some(record =>
        String(record.external_id) === String(match.id) && record.source === match.source
      )) return key;
    }
  }
  const identity = fixtureIdentity(match);
  const timestamp = Date.parse(match.date);
  for (const [key, item] of unique) {
    if (!Number.isFinite(timestamp) || item.sport !== match.sport) continue;
    const existingTime = Date.parse(item.date);
    if (!Number.isFinite(existingTime)) continue;
    const sameTeams = canonicalTeam(item.home) === canonicalTeam(match.home)
      && canonicalTeam(item.away) === canonicalTeam(match.away);
    const sameTennisPlayers = match.sport === "tennis" &&
      ((canonicalTeam(item.home) === canonicalTeam(match.home) && canonicalTeam(item.away) === canonicalTeam(match.away)) ||
       (canonicalTeam(item.home) === canonicalTeam(match.away) && canonicalTeam(item.away) === canonicalTeam(match.home)));
    if (key === identity && Math.abs(existingTime - timestamp) <= 36 * 60 * 60 * 1000) return key;
    // Tennis player order may differ between providers; compare the pair without direction.
    if ((sameTeams || sameTennisPlayers) && Math.abs(existingTime - timestamp) <= 12 * 60 * 60 * 1000) return key;
  }
  return null;
}

// A confirmed start/final status must not be downgraded by a newer but weaker
// provider response (for example, "unknown" from a fixture-only source).
function fixtureStatusRank(value) {
  const status = String(value || "").toLowerCase().replace(/[.\s-]+/g, "_");
  if (/^(finished|final|full_time|ft|completed|ended|post|after_extra_time)$/.test(status)) return 4;
  if (/^(live|live_now|started|match_started|in|in_progress|inprogress|in_play|playing|playing_now|1h|2h|3h|4h|ht|half_time|halftime|break|1st_half|first_half|2nd_half|second_half|extra_time|overtime|penalties|q[1-4]|quarter_[1-4]|period_[1-4]|1st_period|2nd_period|3rd_period|4th_period|1st_quarter|2nd_quarter|3rd_quarter|4th_quarter)$/.test(status)) return 3;
  if (/^(unknown|tbd|tbc|unconfirmed|not_confirmed)$/.test(status)) return 2;
  if (/^(upcoming|scheduled|not_started|pre|fixture)$/.test(status)) return 1;
  return 0;
}
for (const rawIncoming of [...previousMatches, ...all]) {
  if (isGenericTeamName(rawIncoming.home) || isGenericTeamName(rawIncoming.away)) {
    skipped.push({ id: rawIncoming.id || null, sport: rawIncoming.sport || "unknown",
      competition: rawIncoming.competition || null,
      reason: "Generic placeholder team name; removed from active fixtures." });
    continue;
  }
  const kickoff = Date.parse(rawIncoming.date || "");
  const staleUpcoming = rawIncoming.status === "upcoming" && Number.isFinite(kickoff) && kickoff <= Date.now();
  const staleNote = "Horaire passé; statut de la rencontre non confirmé par la source.";
  const incoming = staleUpcoming ? {
    ...rawIncoming,
    status: "unknown",
    status_detail: String(rawIncoming.status_detail || "").includes(staleNote)
      ? rawIncoming.status_detail
      : [rawIncoming.status_detail, staleNote].filter(Boolean).join(" ")
  } : rawIncoming;
  const identity = fixtureIdentity(incoming);
  const existingKey = findExisting(incoming);
  const incomingRecords = Array.isArray(incoming.source_records) && incoming.source_records.length
    ? incoming.source_records
    : [{
        source: incoming.source || "unknown",
        source_url: incoming.source_url || null,
        verified_at: incoming.verified_at || null,
        external_id: incoming.id || null
      }];
  if (!existingKey) {
    unique.set(identity, {
      ...incoming,
      sources: sourceNames(incoming),
      source_records: incomingRecords,
      source_urls: [...new Set([...(incoming.source_urls || []), incoming.source_url].filter(Boolean))]
    });
    continue;
  }
  const current = unique.get(existingKey);
  const incomingTime = Date.parse(incoming.verified_at || incoming.date || 0);
  const currentTime = Date.parse(current.verified_at || current.date || 0);
  const richness = value => {
    const count = item => {
      if (item === null || item === undefined || item === "") return 0;
      if (Array.isArray(item)) return item.reduce((sum, child) => sum + count(child), 0) + (item.length ? 1 : 0);
      if (typeof item === "object") return Object.entries(item).reduce((sum, [key, child]) =>
        sum + (/^(id|source|source_url|source_urls|sources|verified_at|date)$/i.test(key) ? 0 : count(child)), 0);
      return 1;
    };
    const statisticalFields = ["statistics","recent_results","sportapi_recent_statistics","event_statistics",
      "player_statistics","match_statistics","basketball_analysis","tennis_analysis","team_statistics"];
    const verifiedStats = statisticalFields.reduce((sum,key) => sum + count(value[key]) * 12, 0);
    return count(value) + verifiedStats + (Array.isArray(value.source_records) ? value.source_records.length * 2 : 0);
  };
  const mergeEvidence = (left, right) => {
    if (left === undefined || left === null || left === "") return right;
    if (right === undefined || right === null || right === "") return left;
    if (Array.isArray(left) && Array.isArray(right)) {
      const rows = [...left, ...right];
      return [...new Map(rows.map(row => [JSON.stringify(row), row])).values()];
    }
    if (left && right && typeof left === "object" && typeof right === "object" &&
        !Array.isArray(left) && !Array.isArray(right)) {
      const result = { ...left };
      for (const [key,value] of Object.entries(right)) result[key] = key in result
        ? mergeEvidence(result[key], value) : value;
      return result;
    }
    return right;
  };
  const incomingRichness = richness(incoming), currentRichness = richness(current);
  const preferred = incomingRichness > currentRichness ||
    (incomingRichness === currentRichness && Number.isFinite(incomingTime) && (!Number.isFinite(currentTime) || incomingTime >= currentTime))
    ? incoming : current;
  const records = [...(current.source_records || []), ...incomingRecords];
  const dedupedRecords = [...new Map(records.map(record => [
    [record.source, record.external_id || record.source_url || ""].join("|"), record
  ])).values()];
  const merged = {
    ...current,
    ...incoming,
    ...preferred,
    // Preserve the strongest verified state across independent sources.
    status: fixtureStatusRank(current.status) >= fixtureStatusRank(incoming.status)
      ? (current.status || incoming.status) : incoming.status,
    id: current.id || incoming.id,
    sources: [...new Set([...sourceNames(current), ...sourceNames(incoming)])],
    source_records: dedupedRecords,
    source_urls: [...new Set([
      ...(current.source_urls || []), current.source_url,
      ...(incoming.source_urls || []), incoming.source_url
    ].filter(Boolean))],
    verified_at: [current.verified_at, incoming.verified_at].filter(Boolean).sort().at(-1) || null,
    home_logo: preferred.home_logo || current.home_logo || incoming.home_logo || null,
    away_logo: preferred.away_logo || current.away_logo || incoming.away_logo || null,
    competition: [current.competition, incoming.competition].find(value => value && !/^(football|basketball)$/i.test(String(value).trim()))
      || current.competition || incoming.competition,
    // Preserve SportAPI team IDs across cross-provider fixture merges. The
    // historical-statistics collector needs these IDs even when ESPN owns
    // the canonical fixture ID or is selected as the preferred record.
    sportapi_home_team_id: current.sportapi_home_team_id || incoming.sportapi_home_team_id ||
      current.source_records?.find(record => record.source === "SportAPI.ai")?.home_team_id ||
      incoming.source_records?.find(record => record.source === "SportAPI.ai")?.home_team_id || null,
    sportapi_away_team_id: current.sportapi_away_team_id || incoming.sportapi_away_team_id ||
      current.source_records?.find(record => record.source === "SportAPI.ai")?.away_team_id ||
      incoming.source_records?.find(record => record.source === "SportAPI.ai")?.away_team_id || null,
    // Keep each provider's identifiers and logos separate. Numeric IDs are not portable between APIs.
    espn_home_team_id: current.espn_home_team_id || incoming.espn_home_team_id || null,
    espn_away_team_id: current.espn_away_team_id || incoming.espn_away_team_id || null,
    espn_home_logo: current.espn_home_logo || incoming.espn_home_logo || null,
    espn_away_logo: current.espn_away_logo || incoming.espn_away_logo || null,
    home_sportapi_logo: current.home_sportapi_logo || incoming.home_sportapi_logo || null,
    away_sportapi_logo: current.away_sportapi_logo || incoming.away_sportapi_logo || null,
    // Preserve the richest verified statistical dossier when duplicate fixtures merge.
    statistics: mergeEvidence(current.statistics, incoming.statistics),
    recent_results: mergeEvidence(current.recent_results, incoming.recent_results),
    sportapi_recent_statistics: mergeEvidence(current.sportapi_recent_statistics, incoming.sportapi_recent_statistics),
    event_statistics: mergeEvidence(current.event_statistics, incoming.event_statistics),
    player_statistics: mergeEvidence(current.player_statistics, incoming.player_statistics),
    match_statistics: mergeEvidence(current.match_statistics, incoming.match_statistics),
    basketball_analysis: mergeEvidence(current.basketball_analysis, incoming.basketball_analysis),
    tennis_analysis: mergeEvidence(current.tennis_analysis, incoming.tennis_analysis),
    sportscore_match_data: mergeEvidence(current.sportscore_match_data, incoming.sportscore_match_data)
  };
  unique.delete(existingKey);
  unique.set(identity, merged);
}
// Keep a rolling 7-day fixture reserve so analysis can promote replacements as matches start.
const COLLECTION_WINDOW_HOURS = 7 * 24;
const FINISHED_RECHECK_DAYS = 14;
const collectionNow = Date.now();
const collectionEnd = collectionNow + COLLECTION_WINDOW_HOURS * 60 * 60 * 1000;
const finishedCutoff = collectionNow - FINISHED_RECHECK_DAYS * 24 * 60 * 60 * 1000;
const matches = [...unique.values()].filter(match => {
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff)) return false;
  const state = String(match.status || "").toLowerCase().replace(/[.\s-]+/g, "_");
  if (/^(live|live_now|started|match_started|in|in_progress|inprogress|in_play|playing|playing_now|1h|2h|ht|half_time|halftime|q[1-4]|quarter_[1-4]|period_[1-4])$/.test(state)) return true;
  if (/^(finished|final|full_time|ft|completed|ended|post|after_extra_time)$/.test(state)) return kickoff >= finishedCutoff;
  return kickoff >= collectionNow && kickoff <= collectionEnd;
}).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
// Country metadata. Domestic leagues identify the club country; international
// competitions use explicit team mappings. Unknown teams are never guessed.
const countryInfo = {
  ENG:{name:"Angleterre",flag:String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0065,0xE006E,0xE0067,0xE007F)}, SCO:{name:"Écosse",flag:String.fromCodePoint(0x1F3F4,0xE0067,0xE0062,0xE0073,0xE0063,0xE0074,0xE007F)}, BEL:{name:"Belgique",flag:"🇧🇪"},
  POR:{name:"Portugal",flag:"🇵🇹"}, ITA:{name:"Italie",flag:"🇮🇹"}, ESP:{name:"Espagne",flag:"🇪🇸"},
  FRA:{name:"France",flag:"🇫🇷"}, NED:{name:"Pays-Bas",flag:"🇳🇱"}, GER:{name:"Allemagne",flag:"🇩🇪"},
  MEX:{name:"Mexique",flag:"🇲🇽"}, TUR:{name:"Turquie",flag:"🇹🇷"}, NOR:{name:"Norvège",flag:"🇳🇴"},
  USA:{name:"États-Unis",flag:"🇺🇸"}, BRA:{name:"Brésil",flag:"🇧🇷"}, ARG:{name:"Argentine",flag:"🇦🇷"},
  KSA:{name:"Arabie saoudite",flag:"🇸🇦"}, AUT:{name:"Autriche",flag:"🇦🇹"}, SUI:{name:"Suisse",flag:"🇨🇭"},
  DEN:{name:"Danemark",flag:"🇩🇰"}, SWE:{name:"Suède",flag:"🇸🇪"}, GRE:{name:"Grèce",flag:"🇬🇷"},
  CRO:{name:"Croatie",flag:"🇭🇷"}, SRB:{name:"Serbie",flag:"🇷🇸"}, UKR:{name:"Ukraine",flag:"🇺🇦"},
  POL:{name:"Pologne",flag:"🇵🇱"}, CZE:{name:"Tchéquie",flag:"🇨🇿"}, JPN:{name:"Japon",flag:"🇯🇵"},
  KOR:{name:"Corée du Sud",flag:"🇰🇷"}, AUS:{name:"Australie",flag:"🇦🇺"}, CAN:{name:"Canada",flag:"🇨🇦"},
  MAR:{name:"Maroc",flag:"🇲🇦"}, ALG:{name:"Algérie",flag:"🇩🇿"}, TUN:{name:"Tunisie",flag:"🇹🇳"},
  EGY:{name:"Égypte",flag:"🇪🇬"}, RSA:{name:"Afrique du Sud",flag:"🇿🇦"}, IRL:{name:"Irlande",flag:"🇮🇪"},
  IND:{name:"Inde",flag:"🇮🇳"}, PAK:{name:"Pakistan",flag:"🇵🇰"}, BAN:{name:"Bangladesh",flag:"🇧🇩"},
  SRI:{name:"Sri Lanka",flag:"🇱🇰"}, NZL:{name:"Nouvelle-Zélande",flag:"🇳🇿"}, AFG:{name:"Afghanistan",flag:"🇦🇫"},
  ZIM:{name:"Zimbabwe",flag:"🇿🇼"}, UAE:{name:"Émirats arabes unis",flag:"🇦🇪"},
  WAL:{name:"Pays de Galles",flag:"🏴"}, NIR:{name:"Irlande du Nord",flag:"🇬🇧"}
};
function competitionCountry(competition) {
  const value=String(competition||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if (/algerian|algeria|ligue 1 algerienne|ligue professionnelle algerienne/.test(value)) return "ALG";
  if (/scottish|scotland/.test(value)) return "SCO";
  if (/english|england|premier league|championship/.test(value)) return "ENG";
  if (/belgian|belgium|jupiler/.test(value)) return "BEL";
  if (/primeira liga|portuguese|portugal/.test(value)) return "POR";
  if (/italian|italy|serie a/.test(value)) return "ITA";
  if (/spanish|spain|la liga/.test(value)) return "ESP";
  if (/french|france|ligue 1/.test(value)) return "FRA";
  if (/dutch|netherlands|eredivisie/.test(value)) return "NED";
  if (/german|germany|bundesliga/.test(value)) return "GER";
  if (/liga mx|mexican|mexico/.test(value)) return "MEX";
  if (/turkish|turkey|super lig/.test(value)) return "TUR";
  if (/mls|major league soccer|united states|nba|ncaa|college basketball/.test(value)) return "USA";
  if (/brazilian|brazil|serie a brazil/.test(value)) return "BRA";
  if (/argentine|argentina|primera division argentina/.test(value)) return "ARG";
  if (/saudi|saudi arabia/.test(value)) return "KSA";
  if (/austrian|austria/.test(value)) return "AUT";
  if (/swiss|switzerland/.test(value)) return "SUI";
  if (/danish|denmark/.test(value)) return "DEN";
  if (/swedish|sweden/.test(value)) return "SWE";
  if (/greek|greece/.test(value)) return "GRE";
  if (/croatian|croatia/.test(value)) return "CRO";
  if (/serbian|serbia/.test(value)) return "SRB";
  if (/ukrainian|ukraine/.test(value)) return "UKR";
  if (/polish|poland/.test(value)) return "POL";
  if (/czech|czechia/.test(value)) return "CZE";
  return null;
}
const clubCountries = new Map([
  ["lillestrom","NOR"],["bournemouth","ENG"],["toronto raptors","CAN"],
  ["mc alger","ALG"],["mouloudia alger","ALG"],["cr belouizdad","ALG"],["js kabylie","ALG"],["usm alger","ALG"],["es setif","ALG"],["cs constantine","ALG"],["mc oran","ALG"],["js saoura","ALG"],["paradou ac","ALG"],["aso chlef","ALG"],["olympique akbou","ALG"],["us biskra","ALG"],["es mostaganem","ALG"],["mb rouissat","ALG"],
  ["bodo glimt","NOR"],["atletico madrid","ESP"],["real madrid","ESP"],["barcelona","ESP"],["athletic club","ESP"],
  ["arsenal","ENG"],["chelsea","ENG"],["liverpool","ENG"],["manchester city","ENG"],["manchester united","ENG"],["tottenham hotspur","ENG"],
  ["bayern munich","GER"],["borussia dortmund","GER"],["bayer leverkusen","GER"],["rb leipzig","GER"],
  ["internazionale","ITA"],["inter","ITA"],["ac milan","ITA"],["juventus","ITA"],["napoli","ITA"],["roma","ITA"],
  ["benfica","POR"],["fc porto","POR"],["sporting cp","POR"],["psv eindhoven","NED"],["ajax amsterdam","NED"],["feyenoord rotterdam","NED"],
  ["paris saint germain","FRA"],["psg","FRA"],["marseille","FRA"],["monaco","FRA"],["lille","FRA"],
  ["club brugge","BEL"],["anderlecht","BEL"],["union saint gilloise","BEL"],["royal antwerp","BEL"],["charleroi","BEL"],
  ["galatasaray","TUR"],["fenerbahce","TUR"],["besiktas","TUR"],["celtic","SCO"],["rangers","SCO"],
  ["inter miami","USA"],["la galaxy","USA"],["los angeles fc","USA"],["flamengo","BRA"],["palmeiras","BRA"],["river plate","ARG"],["boca juniors","ARG"],
  ["al hilal","KSA"],["al nassr","KSA"],["al ittihad","KSA"],["al ahli","KSA"],["fc copenhagen","DEN"],["fc midtjylland","DEN"],
  ["salzburg","AUT"],["red bull salzburg","AUT"],["young boys","SUI"],["basel","SUI"],["dinamo zagreb","CRO"],["shakhtar donetsk","UKR"]
]);
const nationalTeams = new Map([
  ["algeria","ALG"],["algerie","ALG"],["india","IND"],["pakistan","PAK"],["bangladesh","BAN"],["sri lanka","SRI"],["new zealand","NZL"],["afghanistan","AFG"],["west indies","WI"],["zimbabwe","ZIM"],["united arab emirates","UAE"],["morocco","MAR"],["maroc","MAR"],["tunisia","TUN"],["tunisie","TUN"],
  ["egypt","EGY"],["senegal","SEN"],["nigeria","NGA"],["ghana","GHA"],["ivory coast","CIV"],["cote d ivoire","CIV"],
  ["france","FRA"],["england","ENG"],["scotland","SCO"],["wales","WAL"],["northern ireland","NIR"],["spain","ESP"],
  ["germany","GER"],["italy","ITA"],["portugal","POR"],["netherlands","NED"],["belgium","BEL"],["brazil","BRA"],
  ["argentina","ARG"],["united states","USA"],["usa","USA"],["mexico","MEX"],["japan","JPN"],["south korea","KOR"],
  ["australia","AUS"],["canada","CAN"],["saudi arabia","KSA"],["croatia","CRO"],["serbia","SRB"],["denmark","DEN"],
  ["sweden","SWE"],["norway","NOR"],["poland","POL"],["ukraine","UKR"],["switzerland","SUI"],["austria","AUT"],
  ["greece","GRE"],["czech republic","CZE"],["czechia","CZE"],["south africa","RSA"],["ireland","IRL"]
]);
for (const [code, meta] of Object.entries({SEN:{name:"Sénégal",flag:"🇸🇳"},NGA:{name:"Nigeria",flag:"🇳🇬"},GHA:{name:"Ghana",flag:"🇬🇭"},CIV:{name:"Côte d’Ivoire",flag:"🇨🇮"}})) countryInfo[code]=meta;
function resolveCountry(team, competition) {
  const normalized=canonicalTeam(team);
  const code=nationalTeams.get(normalized)||clubCountries.get(normalized)||competitionCountry(competition);
  return code&&countryInfo[code]?{code,...countryInfo[code]}:null;
}
for (const match of matches) {
  const homeCountry=resolveCountry(match.home_country_name || match.home,match.competition), awayCountry=resolveCountry(match.away_country_name || match.away,match.competition);
  match.home_country=homeCountry?.name||null; match.home_country_code=homeCountry?.code||null; match.home_flag=homeCountry?.flag||null;
  match.away_country=awayCountry?.name||null; match.away_country_code=awayCountry?.code||null; match.away_flag=awayCountry?.flag||null;
}

// Collect club crests from ESPN's public team directories, independently of fixture payloads.
// This is deliberately separate from the scoreboard event objects: those often omit team logos.
const badgeLeagues = [
  ...espnLeagues.map(([slug,label])=>({sport:"football",slug,label})),
  ...additionalEspnLeagues
];
const normalizeBadgeTeam = value => String(value||"").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g,"").toLowerCase()
  .replace(/&/g," and ").replace(/[^a-z0-9]+/g," ").trim();
const badgeById = new Map(), badgeByName = new Map();
const saveBadge = (sport,team) => {
  if(!team || typeof team!=="object") return;
  const candidates = [
    ...(Array.isArray(team.logos)?team.logos:[]).map(item=>item?.href),
    team.logo, team.logos?.[0]?.url, team.logoUrl
  ].filter(value=>typeof value==="string" && /^https:\/\//i.test(value));
  const url = candidates[0];
  if(!url) return;
  const record={url,name:team.displayName||team.name||team.shortDisplayName||null,
    team_id:team.id?String(team.id):null,sport,source:"ESPN"};
  if(record.team_id) badgeById.set(sport+":"+record.team_id,record);
  for(const label of [team.displayName,team.name,team.shortDisplayName]){
    const key=normalizeBadgeTeam(label), mapKey=sport+":"+key;
    if(!key) continue;
    if(!badgeByName.has(mapKey)) badgeByName.set(mapKey,record);
    else if(badgeByName.get(mapKey)?.url!==record.url) badgeByName.set(mapKey,null);
  }
};
for(const [index,league] of badgeLeagues.entries()){
  if(index>0) await sleep(900);
  try{
    const url=`https://site.api.espn.com/apis/site/v2/sports/${league.sport}/${league.slug}/teams?limit=1000`;
    const response=await fetch(url,{headers:{accept:"application/json","user-agent":"ExpertCoupon-team-badge-collector/1.0"},signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error("HTTP "+response.status);
    const payload=await response.json();
    const entries=payload.sports?.flatMap(item=>item.leagues||[])?.flatMap(item=>item.teams||[])
      || payload.leagues?.flatMap(item=>item.teams||[]) || payload.teams || [];
    for(const entry of entries) saveBadge(league.sport,entry.team||entry);
  }catch(error){
    console.warn(`ESPN team directory skipped ${league.slug}: ${String(error)}`);
  }
}
for(const match of matches){
  for(const side of ["home","away"]){
    if(match[side+"_logo"]) continue;
    const sport=match.sport==="basketball"?"basketball":"football";
    const id=match["espn_"+side+"_team_id"]?badgeById.get(sport+":"+String(match["espn_"+side+"_team_id"])):null;
    const named=badgeByName.get(sport+":"+normalizeBadgeTeam(match[side]));
    const badge=id||named||null;
    if(badge) match["espn_"+side+"_logo"]=badge.url;
    // Rebuild the public logo only from source-bound logos; discard old mixed-provider cache values.
    match[side+"_logo"]=match[side+"_badge_url"]||match["espn_"+side+"_logo"]||match[side+"_sportapi_logo"]||null;
  }
}
const teamBadges=[...new Map([...badgeById.values()].map(item=>[item.sport+":"+item.team_id,item])).values()];
await fs.writeFile("data/team-badges.json",JSON.stringify({
  generated_at:new Date().toISOString(),source:"ESPN public team directories",
  teams_collected:teamBadges.length,
  matches_with_both_badges:matches.filter(match=>match.home_logo&&match.away_logo).length,
  matches_with_one_or_more_badges:matches.filter(match=>match.home_logo||match.away_logo).length,
  teams:teamBadges
},null,2)+"\n");
console.log(`Collected ${teamBadges.length} team crests; ${matches.filter(match=>match.home_logo||match.away_logo).length}/${matches.length} matches have at least one crest.`);
await fs.mkdir("data", { recursive: true });
await fs.writeFile("data/matches.json", JSON.stringify({
  matches,
  count: matches.length,
  sports_covered: [...new Set(matches.map(match => match.sport))],
  additional_competitions_checked: additionalEspnLeagues.map(league => ({ ...league, fixtures_collected: additionalSportCounts[league.slug] || 0 })),
  additional_sport_diagnostics: additionalSportDiagnostics,
  cricket_series_checked: cricketSeriesChecked,
  cricket_fixtures_collected: cricketFixturesCollected,
  competitions_checked: thesportsdbAttemptedThisRun
    ? thesportsdbLeaguesThisCycle.map(({ id, label, expectedSport }) => ({ id, label, sport: expectedSport }))
    : [],
  competitions_available_for_rotation: leagues.length,
  collection_rotation: {
    cycle_hours: 4,
    thesportsdb_competitions_per_cycle: THESPORTSDB_LEAGUES_PER_CYCLE,
    espn_football_calendar_days_per_competition: 7,
    espn_additional_sport_calendar_days_per_competition: 7,
    upcoming_fixture_window_hours: COLLECTION_WINDOW_HOURS,
    finished_fixture_recheck_days: FINISHED_RECHECK_DAYS,
    slot: rotationSlot
  },
  team_badges_summary: {
    matches_with_both_badges: matches.filter(match => /^https:\/\//i.test(match.home_logo || "") && /^https:\/\//i.test(match.away_logo || "")).length,
    matches_with_one_or_more_badges: matches.filter(match => match.home_logo || match.away_logo).length,
    source: "ESPN team metadata; official image URLs retained only when supplied by the source"
  },
  sources: SPORTAPI_ONLY ? ["SportAPI.ai"] : ["TheSportsDB", "ESPN"],
  generated_at: new Date().toISOString(),
  errors,
  skipped_events: skipped,
  coverage_note: "Collecte active glissante sur les 7 prochains jours pour constituer une réserve de remplacements; les matchs en direct restent suivis et les résultats terminés des 14 derniers jours sont conservés pour archivage. Chaque rencontre doit avoir un sport source reconnu et correspondre au sport attendu de sa compétition."
}, null, 2) + "\n");
console.log(`Wrote ${matches.length} verified fixtures across ${[...new Set(matches.map(match => match.sport))].join(", ")} from TheSportsDB + ESPN; source errors: ${errors.length}; skipped: ${skipped.length}`);

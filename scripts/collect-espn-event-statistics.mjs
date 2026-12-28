import fs from "node:fs/promises";

const matchesPath = "data/matches.json";
const cachePath = "data/espn-event-statistics.json";
const maxRequests = 72;
const now = new Date();
const nowMs = now.getTime();
const horizon = nowMs + 14 * 24 * 60 * 60 * 1000;
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const isHttpUrl = value => {
  try { const url = new URL(String(value || "")); return ["http:", "https:"].includes(url.protocol); }
  catch { return false; }
};
const footballSlugs = new Map([
  ["English Premier League","eng.1"],["Premier League 2026/2027","eng.1"],
  ["English Championship","eng.2"],["Scottish Premiership","sco.1"],
  ["German Bundesliga","ger.1"],["1. Fußball-Bundesliga 2026/2027","ger.1"],
  ["Italian Serie A","ita.1"],["French Ligue 1","fra.1"],["Spanish La Liga","esp.1"],
  ["Dutch Eredivisie","ned.1"],["Eredivisie 2026/2027","ned.1"],
  ["Belgian Pro League","bel.1"],["UEFA Champions League","uefa.champions"],
  ["Champions League 2026/2027","uefa.champions"],["UEFA Europa League","uefa.europa"],
  ["Europa League 2026/27","uefa.europa"],["MLS","usa.1"],["Liga MX","mex.1"],
  ["Brazilian Serie A","bra.1"],["Argentine Primera División","arg.1"],
  ["Portuguese Primeira Liga","por.1"],["Turkish Süper Lig","tur.1"],["Saudi Pro League","ksa.1"],
  ["Australian A-League Men","aus.1"],["Italian Serie B","ita.2"],["National League","eng.5"],
  ["English League Championship","eng.2"],["Championship","eng.2"],["Scottish Premier League","sco.1"],
  ["Premier League","eng.1"],["Ligue 1","fra.1"],["Serie A","ita.1"],
  ["Primera Division","esp.1"],["Primeira Liga","por.1"]
]);
const basketballSlugs = new Map([["NBA","nba"],["NCAA Men's Basketball","mens-college-basketball"]]);

const input = JSON.parse(await fs.readFile(matchesPath, "utf8"));
const matches = Array.isArray(input.matches) ? input.matches : [];
let cache = { schema_version: 1, provider: "ESPN public event summaries", updated_at: null, blocked: false, events: {} };
try { cache = { ...cache, ...JSON.parse(await fs.readFile(cachePath, "utf8")) }; } catch {}
let audit = null;
try { audit = JSON.parse(await fs.readFile("data/espn-event-statistics-audit.json", "utf8")); } catch {}

// Remove legacy mislabelled basketball half scores. Basketball summaries use
// quarter linescores; old cache entries must not be shown as football halves.
for (const event of Object.values(cache.events || {})) {
  if (event?.sport !== "basketball" || !Array.isArray(event.teams)) continue;
  for (const team of event.teams) {
    if (!Array.isArray(team.statistics)) continue;
    team.statistics = team.statistics.filter(stat =>
      !["firstHalfGoals", "secondHalfGoals"].includes(String(stat.name || ""))
    );
  }
}
const auditEventKey = audit?.sample?.sport && audit?.sample?.slug && audit?.sample?.event_id
  ? [audit.sample.sport, audit.sample.slug, String(audit.sample.event_id)].join("|") : null;

const candidates = new Map();
for (const match of matches) {
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff) || kickoff < nowMs || kickoff > horizon ||
      match.sport !== "football") continue;
  const slug = match.sport === "football"
    ? footballSlugs.get(match.competition)
    : basketballSlugs.get(match.competition);
  if (!slug) continue;
  const sections = match.sport === "football"
    ? (match.recent_results || [])
    : [
        { team: match.home, team_id: match.home_team_id, results: match.basketball_analysis?.home?.recent_results || [] },
        { team: match.away, team_id: match.away_team_id, results: match.basketball_analysis?.away?.recent_results || [] }
      ];
  for (const section of sections) for (const result of section.results || []) {
    const eventId = String(result.event_id || "");
    const playedAt = Date.parse(result.date || "");
    if (!/^\d+$/.test(eventId) || !Number.isFinite(playedAt) || playedAt >= kickoff ||
        String(result.source || "").toLowerCase() !== "espn") continue;
    const key = [match.sport, slug, eventId].join("|");
    const previousEvent = cache.events[key];
    const previousAt = Date.parse(previousEvent?.retrieved_at || "");
    const ageHours = Number.isFinite(previousAt) ? (nowMs - previousAt) / 3600000 : Infinity;
    // Recheck temporary gaps periodically; never retry an exhausted endpoint in a tight loop.
    if (previousEvent?.status === "available") continue;
    if (previousEvent?.status === "no_statistics" && ageHours < 24 * 7) continue;
    if (previousEvent?.status === "not_found" && ageHours < 24 * 30) continue;
    if (previousEvent?.status === "blocked_http_429" && ageHours < 6) continue;
    if (key === auditEventKey) continue;
    const previous = candidates.get(key);
    const currentStats = match.verified_statistics || match.statistics || {};
    const homeSample = Number(currentStats.home?.sample_size || 0);
    const awaySample = Number(currentStats.away?.sample_size || 0);
    const priorityScore = (homeSample === 0 ? 3 : 0) + (awaySample === 0 ? 3 : 0) +
      (homeSample > 0 && homeSample < 3 ? 1 : 0) + (awaySample > 0 && awaySample < 3 ? 1 : 0);
    const item = {
      key, sport: match.sport, slug, event_id: eventId,
      date: new Date(playedAt).toISOString(),
      competition: result.competition || match.competition,
      match_id: String(match.id),
      upcoming_match: match.home + " - " + match.away,
      historical_team: section.team || result.team || null,
      historical_team_id: section.team_id || null,
      historical_opponent: result.opponent || null,
      priority_score: priorityScore
    };
    if (!previous || priorityScore > previous.priority_score ||
        (priorityScore === previous.priority_score && playedAt > Date.parse(previous.date))) candidates.set(key, item);
  }
}
const bySport = {
  football: [...candidates.values()].filter(item => item.sport === "football").sort((a, b) => b.priority_score - a.priority_score || Date.parse(b.date) - Date.parse(a.date)),
  basketball: []
};
const candidateCountsBySport = { football: bySport.football.length, basketball: bySport.basketball.length };
const queue = [];
let sportIndex = 0;
while (queue.length < maxRequests && bySport.football.length) {
  const sport = sportIndex % 2 === 0 ? "football" : "basketball";
  const alternate = sport === "football" ? "basketball" : "football";
  const item = bySport[sport].shift() || bySport[alternate].shift();
  if (item) queue.push(item);
  sportIndex++;
}
const teamStatRows = (payload, sport) => {
  const rows = [];
  const periodScores = new Map();
  const headerCompetitors = payload.header?.competitions?.[0]?.competitors || [];
  for (const competitor of headerCompetitors) {
    const teamId = String(competitor.team?.id || competitor.id || "");
    const linescores = Array.isArray(competitor.linescores) ? competitor.linescores : [];
    if (!teamId || !linescores.length) continue;
    if (sport === "football" && linescores.length >= 2) {
      periodScores.set(teamId, { firstHalf: linescores[0]?.value ?? linescores[0]?.displayValue,
        secondHalf: linescores[1]?.value ?? linescores[1]?.displayValue });
    } else if (sport === "basketball") {
      periodScores.set(teamId, { quarters: linescores.map((line, index) => ({
        name: "quarter" + (index + 1) + "Points",
        label: "Quarter " + (index + 1) + " Points",
        value: Number(line?.value ?? line?.displayValue)
      })).filter(row => Number.isFinite(row.value)) });
    }
  }
  for (const team of payload.boxscore?.teams || []) {
    const stats = [];
    for (const stat of team.statistics || []) {
      const name = stat.name || stat.abbreviation || stat.label;
      if (!name) continue;
      const raw = stat.value ?? stat.displayValue ?? null;
      const numeric = raw !== null && raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null;
      stats.push({ name: String(name), label: String(stat.label || stat.name || name),
        value: numeric, display_value: stat.displayValue !== undefined ? String(stat.displayValue) : (raw === null ? null : String(raw)) });
    }
    const teamId = String(team.team?.id || team.id || "");
    const periods = periodScores.get(teamId);
    if (periods?.quarters?.length) stats.push(...periods.quarters.map(row => ({ ...row, display_value: String(row.value) })));
    if (periods?.firstHalf !== undefined || periods?.secondHalf !== undefined) {
      const first = periods.firstHalf === null || periods.firstHalf === undefined ? null : Number(periods.firstHalf);
      const second = periods.secondHalf === null || periods.secondHalf === undefined ? null : Number(periods.secondHalf);
      if (Number.isFinite(first)) stats.push({ name: "firstHalfGoals", label: "First Half Goals", value: first, display_value: String(first) });
      if (Number.isFinite(second)) stats.push({ name: "secondHalfGoals", label: "Second Half Goals", value: second, display_value: String(second) });
    }
    rows.push({
      team_id: teamId,
      name: team.team?.displayName || team.team?.name || team.displayName || team.name || null,
      statistics: stats
    });
  }
  return rows;
};
const playerStatRows = payload => {
  const rows = [];
  for (const group of payload.boxscore?.players || []) {
    const team = group.team || {};
    const categories = Array.isArray(group.statistics) ? group.statistics : [];
    for (const category of categories) {
      const athletes = category.athletes || category.statistics || [];
      for (const athlete of athletes) {
        const stats = athlete.stats || athlete.statistics || [];
        const labels = category.labels || category.keys || [];
        const values = stats.map((raw, index) => {
          const value = raw === null || raw === "" ? null : (Number.isFinite(Number(raw)) ? Number(raw) : null);
          return { name: String(labels[index] || ("stat_" + (index + 1))), value,
            display_value: raw === null || raw === undefined ? null : String(raw) };
        });
        const name = athlete.athlete?.displayName || athlete.athlete?.fullName ||
          athlete.athlete?.name || athlete.name || null;
        if (name && values.length) rows.push({
          name, athlete_id: String(athlete.athlete?.id || athlete.id || ""),
          team_id: String(team.id || ""), team: team.displayName || team.name || null,
          category: category.name || category.displayName || null, statistics: values
        });
      }
    }
  }
  return rows;
};

const leaderPlayerRows = payload => {
  const rows = [];
  for (const group of payload.leaders || []) {
    const team = group.team || {};
    for (const category of group.leaders || []) {
      for (const leader of category.leaders || []) {
        const athlete = leader.athlete || {};
        const statistics = (leader.statistics || []).map(stat => {
          const raw = stat.value ?? stat.displayValue ?? null;
          const numeric = raw !== null && raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null;
          return { name: String(stat.name || stat.abbreviation || stat.displayName || "stat"),
            value: numeric, display_value: raw === null ? null : String(stat.displayValue ?? raw) };
        });
        const name = athlete.displayName || athlete.fullName || athlete.name || null;
        if (name && statistics.length) rows.push({
          name, athlete_id: String(athlete.id || ""),
          team_id: String(team.id || ""), team: team.displayName || team.name || null,
          category: category.displayName || category.name || null,
          main_stat: leader.mainStat?.label || null,
          main_value: leader.mainStat?.value ?? null,
          summary: leader.summary || null, statistics
        });
      }
    }
  }
  return rows;
};

// Reuse cached ESPN leader cards as verified player evidence. This fills
// older football summaries without spending another API request.
for (const event of Object.values(cache.events || {})) {
  if (!Array.isArray(event.players) || event.players.length) continue;
  const players = leaderPlayerRows({ leaders: Array.isArray(event.leaders) ? event.leaders : [] });
  if (players.length) {
    event.players = players;
    event.player_statistics_source = "event_leaders_cache_migration";
  }
}
let requests = 0;
let succeeded = 0;
let noStats = 0;
let notFound = 0;
const requestedBySport = { football: 0, basketball: 0 };
const succeededBySport = { football: 0, basketball: 0 };
const notFoundBySport = { football: 0, basketball: 0 };
const globalBlockedAt = Date.parse(cache.blocked_at || "");
const globalBlockedAgeHours = Number.isFinite(globalBlockedAt) ? (nowMs - globalBlockedAt) / 3600000 : Infinity;
// A 429 pauses this provider for six hours, not forever. No immediate retry is made.
let blocked = Boolean(cache.blocked) && globalBlockedAgeHours < 6;
if (!blocked && cache.blocked) {
  cache.blocked = false;
  cache.blocked_reason = null;
  cache.unblocked_at = now.toISOString();
}
const errors = [];
for (const item of queue) {
  if (requests >= maxRequests || blocked) break;
  const sportPath = item.sport === "football" ? "soccer" : "basketball";
  const url = new URL("https://site.api.espn.com/apis/site/v2/sports/" + sportPath + "/" + item.slug + "/summary");
  url.searchParams.set("event", item.event_id);
  requests++;
  requestedBySport[item.sport]++;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "ExpertCoupon-internal-event-statistics/1.0" },
      signal: AbortSignal.timeout(15000)
    });
    if (response.status === 429) {
      blocked = true;
      cache.blocked = true;
      cache.blocked_at = now.toISOString();
      cache.blocked_reason = "HTTP 429; automatic requests to ESPN event summaries are paused.";
      cache.events[item.key] = { ...item, status: "blocked_http_429", retrieved_at: now.toISOString(), source_url: url.toString() };
      errors.push({ event_id: item.event_id, status: 429, message: "Quota/rate limit reached; stopped without retry." });
      break;
    }
    if (response.status === 404) {
      cache.events[item.key] = { ...item, status: "not_found", http_status: 404,
        retrieved_at: now.toISOString(), source_url: url.toString(),
        note: "ESPN event summary returned 404; no automatic retry." };
      notFound++;
      notFoundBySport[item.sport]++;
      errors.push({ event_id: item.event_id, sport: item.sport, status: 404,
        message: "Event summary not found; cached to avoid repeated requests." });
      continue;
    }
    if (!response.ok) {
      errors.push({ event_id: item.event_id, status: response.status, message: "HTTP " + response.status });
      continue;
    }
    const payload = await response.json();
    const teams = teamStatRows(payload, item.sport);
    const boxscorePlayers = playerStatRows(payload);
    const players = boxscorePlayers.length ? boxscorePlayers : leaderPlayerRows(payload);
    const status = teams.some(team => team.statistics.length) || players.length ? "available" : "no_statistics";
    cache.events[item.key] = {
      ...item, status, retrieved_at: now.toISOString(), source_url: url.toString(),
      teams, players,
      player_statistics_source: boxscorePlayers.length ? "boxscore" : (players.length ? "event_leaders" : "unavailable"),
      game_info: payload.gameInfo ? {
        venue: payload.gameInfo.venue?.fullName || payload.gameInfo.venue?.name || null,
        attendance: payload.gameInfo.attendance ?? null,
        weather: payload.gameInfo.weather || null
      } : null,
      injuries: Array.isArray(payload.injuries) ? payload.injuries.map(group => ({
        team: group.team?.displayName || group.team?.name || null,
        items: (group.injuries || []).map(injury => ({
          athlete: injury.athlete?.displayName || injury.athlete?.fullName || null,
          status: injury.status || injury.type?.description || null,
          detail: injury.details?.detail || injury.details?.type || null
        }))
      })) : [],
      leaders: Array.isArray(payload.leaders) ? payload.leaders : []
    };
    if (status === "available") {
      succeeded++;
      succeededBySport[item.sport]++;
    } else noStats++;
  } catch (error) {
    errors.push({ event_id: item.event_id, message: String(error?.message ?? error).slice(0, 200) });
  }
}

const findTeamStats = (event, teamName, teamId) => {
  const teams = event?.teams || [];
  return teams.find(team => teamId && team.team_id && String(team.team_id) === String(teamId)) ||
    teams.find(team => normalize(team.name) === normalize(teamName)) || null;
};
let attached = 0;
const attachedBySport = { football: 0, basketball: 0 };
for (const match of matches) {
  const kickoff = Date.parse(match.date || "");
  if (!Number.isFinite(kickoff) || kickoff < nowMs || kickoff > horizon) continue;
  const slug = match.sport === "football" ? footballSlugs.get(match.competition) : basketballSlugs.get(match.competition);
  if (!slug) continue;
  const attach = (section, teamName, teamId) => {
    for (const result of section?.results || []) {
      const key = [match.sport, slug, String(result.event_id || "")].join("|");
      const event = cache.events[key];
      if (!event || event.status !== "available") continue;
      const team = findTeamStats(event, teamName, teamId);
      if (!team?.statistics?.length) continue;
      result.event_statistics = {
        event_id: event.event_id, date: event.date, source: "ESPN",
        source_url: event.source_url, retrieved_at: event.retrieved_at,
        team: team.name, statistics: team.statistics,
        opponent: findTeamStats(event, result.opponent, null),
        player_statistics: event.players.filter(player => normalize(player.team) === normalize(team.name))
      };
      attached++;
      attachedBySport[match.sport]++;
    }
  };
  if (match.sport === "football") {
    for (const section of match.recent_results || []) {
      const isHome = normalize(section.team) === normalize(match.home);
      attach(section, section.team, isHome ? match.home_team_id : match.away_team_id);
    }
  } else {
    attach({ results: match.basketball_analysis?.home?.recent_results || [] }, match.home, match.home_team_id);
    attach({ results: match.basketball_analysis?.away?.recent_results || [] }, match.away, match.away_team_id);
  }
}
// Keep the verified statistical evidence, but remove bulky duplicate ESPN payloads.
// Player rows are already normalized above; raw leaders, old injuries and venue/weather
// metadata are not used by the analysis pipeline and otherwise duplicate large records.
for (const event of Object.values(cache.events || {})) {
  delete event.leaders;
  delete event.injuries;
  delete event.game_info;
}

cache.updated_at = now.toISOString();
cache.last_run = {
  requests, succeeded, no_statistics: noStats, not_found: notFound, errors,
  candidate_counts_by_sport: candidateCountsBySport,
  requested_by_sport: requestedBySport,
  succeeded_by_sport: succeededBySport,
  not_found_by_sport: notFoundBySport,
  attached_by_sport: attachedBySport,
  queue_counts_by_sport: {
    football: queue.filter(item => item.sport === "football").length,
    basketball: queue.filter(item => item.sport === "basketball").length
  },
  candidate_remaining_by_sport: {
    football: Math.max(0, candidateCountsBySport.football - requestedBySport.football),
    basketball: Math.max(0, candidateCountsBySport.basketball - requestedBySport.basketball)
  },
  queued_remaining: Math.max(0,
    candidateCountsBySport.football + candidateCountsBySport.basketball - requests),
  max_requests_per_run: maxRequests,
  attached_result_rows: attached,
  horizon_hours: 336
};
await fs.writeFile(cachePath, JSON.stringify(cache, null, 2) + "\n");
const eventRows = Object.values(cache.events || {});
const statisticsSummary = { schema_version: 1, provider: cache.provider, generated_at: now.toISOString(), updated_at: cache.updated_at, blocked: Boolean(cache.blocked), total_events: eventRows.length, by_sport: {}, totals: { players: 0, team_stat_rows: 0, events_with_player_stats: 0, events_with_team_stats: 0 }, last_run: cache.last_run || null, notes: { football_player_stats: "Extraction depuis ESPN leaders activée; le cache actuel ne contient pas encore de fiches joueurs football.", basketball_player_stats: "Statistiques joueurs archivées; pas des blessures/compositions en temps réel." } };
for (const event of eventRows) {
  const sport = event.sport || "unknown";
  const row = statisticsSummary.by_sport[sport] ||= { events: 0, players: 0, team_stat_rows: 0, events_with_player_stats: 0, events_with_team_stats: 0 };
  const playerCount = (event.players || []).length;
  const teamRows = (event.teams || []).reduce((sum, team) => sum + (team.statistics || []).length, 0);
  row.events++; row.players += playerCount; row.team_stat_rows += teamRows;
  statisticsSummary.totals.players += playerCount; statisticsSummary.totals.team_stat_rows += teamRows;
  if (playerCount) { row.events_with_player_stats++; statisticsSummary.totals.events_with_player_stats++; }
  if (teamRows) { row.events_with_team_stats++; statisticsSummary.totals.events_with_team_stats++; }
}
const footballSummary = statisticsSummary.by_sport.football || { players: 0, events_with_player_stats: 0 };
const basketballSummary = statisticsSummary.by_sport.basketball || { players: 0, events_with_player_stats: 0 };
statisticsSummary.notes.football_player_stats =
  "ESPN : " + footballSummary.players + " fiches joueurs sur " +
  footballSummary.events_with_player_stats + " événements avec statistiques joueurs; historique uniquement, pas de compositions en direct.";
statisticsSummary.notes.basketball_player_stats =
  "ESPN : " + basketballSummary.players + " fiches joueurs sur " +
  basketballSummary.events_with_player_stats + " événements avec statistiques joueurs; historique uniquement, pas de blessures/compositions en direct.";
await fs.writeFile("data/espn-event-statistics-summary.json", JSON.stringify(statisticsSummary, null, 2) + "\n");
await fs.writeFile(matchesPath, JSON.stringify({ ...input, matches,
  event_statistics_collection: cache.last_run,
  event_statistics_provider_status: blocked ? "paused_after_http_429" : "active"
}, null, 2) + "\n");
console.log(JSON.stringify(cache.last_run, null, 2));

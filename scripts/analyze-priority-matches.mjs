import fs from "node:fs/promises";
import { readKnowledgeDatabase } from "./knowledge-store.mjs";
import { isHttpUrl, isValidFootballResult, isValidBasketballResult } from "./analysis-validation.mjs";
import { isBasketballResultFromCompetition } from "./basketball-validation.mjs";
import { buildFootballPredictionMarkets } from "./prediction-markets.mjs";
import { buildBasketballPredictionMarkets } from "./basketball-prediction-markets.mjs";
import { hasMinimumPredictionEvidence, MIN_PREDICTION_MATCHES_PER_TEAM } from "./prediction-evidence.mjs";
// Reads the freshly rebuilt match-knowledge database after the knowledge-base agent.

const matchesFile = "data/matches.json";
const boardFile = "data/agent-board.json";
const input = JSON.parse(await fs.readFile(matchesFile, "utf8"));
const board = JSON.parse(await fs.readFile(boardFile, "utf8"));
let archiveResearch = { generated_at: null, coverage: {}, teams: {}, head_to_head: {} };
try { archiveResearch = JSON.parse(await fs.readFile("data/archive-research.json", "utf8")); } catch {}
let knowledgeDatabase = { sport_history: { basketball: { results: {} } } };
try { knowledgeDatabase = await readKnowledgeDatabase(); } catch {}
const basketballHistoricalRows = Object.values(knowledgeDatabase.sport_history?.basketball?.results || {});
const matches = Array.isArray(input.matches) ? input.matches : [];
// Analyser toutes les rencontres de football à venir dans les 14 prochains jours,
 // pas uniquement les quelques matchs placés dans la file prioritaire.
// Keep specialist analysis aligned with the 14-day collection and public dossier window.
const analysisWindowEnd = Date.now() + 336 * 60 * 60 * 1000;
const selected = matches.filter(match => {
  const kickoff = Date.parse(match.date || "");
  return match.sport === "football" &&
    Number.isFinite(kickoff) && kickoff >= Date.now() && kickoff <= analysisWindowEnd &&
    match.status !== "finished";
});
const selectedIds = new Set(selected.map(match => String(match.id)));
const scheduleBase = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const leagueSlugs = new Map([
  ["English Premier League","eng.1"],["Premier League 2026/2027","eng.1"],["English Championship","eng.2"],
  ["Scottish Premiership","sco.1"],["German Bundesliga","ger.1"],
  ["Italian Serie A","ita.1"],["French Ligue 1","fra.1"],
  ["Spanish La Liga","esp.1"],["Dutch Eredivisie","ned.1"],
  ["Belgian Pro League","bel.1"],["UEFA Champions League","uefa.champions"],
  ["UEFA Europa League","uefa.europa"],["MLS","usa.1"],["Liga MX","mex.1"],
  ["Brazilian Serie A","bra.1"],["Argentine Primera División","arg.1"],
  ["Portuguese Primeira Liga","por.1"],["Turkish Süper Lig","tur.1"],
  ["Saudi Pro League","ksa.1"],
  ["Australian A-League Men","aus.1"],
  ["Italian Serie B","ita.2"],
  ["National League","eng.5"],
  ["English League Championship","eng.2"], ["Championship","eng.2"],
  ["Scottish Premier League","sco.1"],
  ["English Premier League","eng.1"], ["Premier League","eng.1"],
  ["French Ligue 1","fra.1"], ["Ligue 1","fra.1"],
  ["Italian Serie A","ita.1"], ["Serie A","ita.1"],
  ["Spanish La Liga","esp.1"], ["Primera Division","esp.1"],
  ["Portuguese Primeira Liga","por.1"], ["Primeira Liga","por.1"]
]);
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const archiveResearchAge = Date.now() - Date.parse(archiveResearch.generated_at || "");
const archiveResearchFresh = Number.isFinite(archiveResearchAge) && archiveResearchAge >= 0 && archiveResearchAge <= 36 * 60 * 60 * 1000;
const normalizeTeam = value => normalize(value)
  .replace(/^(?:fc|afc|cf|sc|sv|fk|ac|as|cd|rc)\s+/, "")
  .replace(/\s+(?:fc|f c|afc|cf|sc|sv|fk|ac|as|cd|rc|ksv)$/, "").trim();
const archiveProfiles = new Map();
if (archiveResearchFresh) for (const profile of Object.values(archiveResearch.teams || {})) {
  if (profile.sport !== "football") continue;
  for (const key of [normalize(profile.name), normalizeTeam(profile.name)]) {
    if (key && !archiveProfiles.has(key)) archiveProfiles.set(key, profile);
  }
}
// The refreshed knowledge base contains more verified club histories than archive-research alone.
const knowledgeProfiles = new Map();
for (const profile of Object.values(knowledgeDatabase.teams || {})) {
  if (profile.sport !== "football" && !(profile.sports || []).includes("football")) continue;
  for (const name of [profile.name, ...(profile.aliases || [])]) {
    for (const key of [normalize(name), normalizeTeam(name)]) {
      if (!key) continue;
      const previous = knowledgeProfiles.get(key);
      if (!previous || (profile.last_results || []).length > (previous.last_results || []).length) {
        knowledgeProfiles.set(key, profile);
      }
    }
  }
}
const archiveResultsFor = (teamName, kickoff) => {
  const keys = [normalizeTeam(teamName), normalize(teamName)];
  const profiles = [...new Set(keys.flatMap(key => [archiveProfiles.get(key), knowledgeProfiles.get(key)]).filter(Boolean))];
  return profiles.flatMap(profile => profile.last_results || []).filter(row => {
    const date = Date.parse(row.date || ""), verified = Date.parse(row.verified_at || "");
    return Number.isFinite(date) && date < kickoff && date >= kickoff - 180 * 86400000 &&
      Number.isFinite(verified) && verified <= Date.now() && isHttpUrl(row.source_url) &&
      Number.isFinite(Number(row.goals_for ?? row.score_for)) && Number.isFinite(Number(row.goals_against ?? row.score_against));
  }).map(row => ({
    sport: "football", event_id: String(row.event_id || row.match_id || row.id || ""), date: new Date(row.date).toISOString(),
    competition: row.competition || null, opponent: row.opponent || null, venue: row.venue || row.side || null,
    goals_for: Number(row.goals_for ?? row.score_for), goals_against: Number(row.goals_against ?? row.score_against),
    halftime_goals_for: row.halftime_goals_for ?? null, halftime_goals_against: row.halftime_goals_against ?? null,
    result: row.result || row.outcome, source: row.source || "Historique vérifié", source_url: row.source_url,
    verified_at: row.verified_at, license: row.license || null, archived: true
  }));
};
const mergeVerifiedResults = (liveRows, archiveRows, kickoff) => {
  const unique = new Map();
  for (const row of [...liveRows, ...archiveRows]) {
    const date = Date.parse(row.date || "");
    if (!Number.isFinite(date) || date >= kickoff || !isValidFootballResult(row) || !isHttpUrl(row.source_url) || !Date.parse(row.verified_at || "")) continue;
    // Different providers often assign different IDs to the same completed match.
    // Deduplicate by match facts to avoid double-counting one result in the Poisson model.
    const key = [new Date(date).toISOString().slice(0, 10), normalize(row.opponent),
      String(row.venue || ""), row.goals_for, row.goals_against].join("|");
    const previous = unique.get(key);
    if (!previous || row.archived !== true) unique.set(key, row);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
};

const teamIds = new Map();
const teamIdsByLeague = new Map();
const teamSlugById = new Map();
const errors = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const selectedLeagues = [...new Set(selected.filter(match => {
  const hasKnownEspnIds = Boolean(match.home_team_id && match.away_team_id && (
    (match.home_team_id_source === "ESPN" && match.away_team_id_source === "ESPN") ||
    match.source === "ESPN" || String(match.id || "").startsWith("espn-")
  ));
  return !hasKnownEspnIds;
}).map(match => leagueSlugs.get(match.competition)).filter(Boolean))];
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
        if (name) {
        lookup.set(normalize(name), String(team.id));
        lookup.set(normalizeTeam(name), String(team.id));
      }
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
  // IDs from OpenLigaDB/API-Sports/etc. are not interchangeable with ESPN IDs.
  // Resolve by the ESPN league roster first; only trust a supplied ID when the
  // fixture itself is explicitly an ESPN fixture.
  const suppliedIdsAreEspn = match.source === "ESPN" || String(match.id || "").startsWith("espn-") ||
    match.home_team_id_source === "ESPN";
  const suppliedHomeId = match.home_team_id ? String(match.home_team_id) : null;
  const suppliedAwayId = match.away_team_id ? String(match.away_team_id) : null;
  const homeId = lookup.get(normalizeTeam(match.home)) || lookup.get(normalize(match.home)) ||
    (suppliedIdsAreEspn ? suppliedHomeId : null);
  const awayId = lookup.get(normalizeTeam(match.away)) || lookup.get(normalize(match.away)) ||
    (suppliedIdsAreEspn ? suppliedAwayId : null);
  match.source_team_ids = {
    ...(match.source_team_ids || {}),
    home: suppliedHomeId && suppliedHomeId !== homeId ? suppliedHomeId : (match.source_team_ids?.home || null),
    away: suppliedAwayId && suppliedAwayId !== awayId ? suppliedAwayId : (match.source_team_ids?.away || null)
  };
  if (homeId) {
    match.home_team_id = String(homeId);
    match.home_team_id_source = "ESPN";
    teamIds.set(String(homeId), match.home);
    teamSlugById.set(String(homeId), slug);
  } else {
    delete match.home_team_id;
    delete match.home_team_id_source;
  }
  if (awayId) {
    match.away_team_id = String(awayId);
    match.away_team_id_source = "ESPN";
    teamIds.set(String(awayId), match.away);
    teamSlugById.set(String(awayId), slug);
  } else {
    delete match.away_team_id;
    delete match.away_team_id_source;
  }
}
const cache = new Map();
const teamRetrievedAt = new Map();
const retrievedAt = new Date().toISOString();
// Réutiliser les calendriers ESPN déjà collectés pendant 6 h : une nouvelle
// coordination ne doit pas retélécharger les mêmes résultats pour chaque équipe.
const TEAM_RESULTS_CACHE_MS = 6 * 60 * 60 * 1000;
const isRecentCollection = value => {
  const stamp = Date.parse(value || "");
  return Number.isFinite(stamp) && stamp <= Date.now() + 5 * 60 * 1000 &&
    Date.now() - stamp <= TEAM_RESULTS_CACHE_MS;
};
for (const match of matches) {
  if (match.sport !== "football" || match.analysis_evidence?.provider !== "ESPN") continue;
  for (const side of ["home", "away"]) {
    const section = (match.recent_results || []).find(row => row.team === match[side] && row.team_id);
    const sourceStamp = section && Object.prototype.hasOwnProperty.call(section, "source_retrieved_at")
      ? section.source_retrieved_at
      : (match.analysis_evidence.source_retrieved_at || match.analysis_evidence.retrieved_at);
    if (section && Array.isArray(section.results) && isRecentCollection(sourceStamp) && !cache.has(String(section.team_id))) {
      cache.set(String(section.team_id), section.results);
      teamRetrievedAt.set(String(section.team_id), sourceStamp);
    }
  }
}

function parseTeamResults(payload, teamId, scheduleUrl) {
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
      sport: "football",
      event_id: String(event.id || ""),
      date: date.toISOString(),
      competition: event.league?.name || competition?.name || null,
      opponent: opponent.team?.displayName || opponent.team?.name || "Adversaire non communiqué",
      venue: own.homeAway || null,
      goals_for: ownScore,
      goals_against: opponentScore,
      result: ownScore > opponentScore ? "W" : ownScore < opponentScore ? "L" : "D",
      source: "ESPN",
      source_url: scheduleUrl,
      verified_at: retrievedAt
    });
  }
  return results.filter(isValidFootballResult).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
}

const teamEntries = [...teamIds.entries()];
const teamsNeedingRefresh = teamEntries.filter(([teamId]) => !cache.has(String(teamId)));
for (let offset = 0; offset < teamsNeedingRefresh.length; offset += 8) {
  const batch = teamsNeedingRefresh.slice(offset, offset + 8);
  await Promise.all(batch.map(async ([teamId, teamName]) => {
    try {
      const slug = teamSlugById.get(String(teamId));
      if (!slug) throw new Error("Competition ESPN inconnue pour cette équipe; calendrier non interrogé.");
      const scheduleUrl = `${scheduleBase}/${slug}/teams/${encodeURIComponent(teamId)}/schedule`;
      const response = await fetch(scheduleUrl, {
        headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-team-form/1.0" },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      cache.set(teamId, parseTeamResults(payload, teamId, scheduleUrl));
      teamRetrievedAt.set(String(teamId), retrievedAt);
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
  const scored = results.filter(item => item.goals_for > 0).length;
  const cleanSheets = results.filter(item => item.goals_against === 0).length;
  const bothScored = results.filter(item => item.goals_for > 0 && item.goals_against > 0).length;
  const totals = results.map(item => item.goals_for + item.goals_against);
  const halftimeRows = results.filter(item => item.halftime_goals_for !== null && item.halftime_goals_for !== undefined &&
    item.halftime_goals_against !== null && item.halftime_goals_against !== undefined);
  const halftimeFor = halftimeRows.reduce((sum, item) => sum + Number(item.halftime_goals_for), 0);
  const halftimeAgainst = halftimeRows.reduce((sum, item) => sum + Number(item.halftime_goals_against), 0);
  const points = wins * 3 + draws;
  const lastFive = results.slice(0, 5);
  const lastFiveWins = lastFive.filter(item => item.result === "W").length;
  const lastFiveDraws = lastFive.filter(item => item.result === "D").length;
  const split = side => {
    const rows = results.filter(item => String(item.venue || "").toLowerCase() === side);
    const n = rows.length;
    const w = rows.filter(item => item.result === "W").length;
    const d = rows.filter(item => item.result === "D").length;
    const gf = rows.reduce((sum, item) => sum + item.goals_for, 0);
    const ga = rows.reduce((sum, item) => sum + item.goals_against, 0);
    return {
      sample_size: n, wins: w, draws: d, losses: n - w - d,
      win_rate: n ? Number((w / n * 100).toFixed(1)) : null,
      average_goals_for: n ? Number((gf / n).toFixed(2)) : null,
      average_goals_against: n ? Number((ga / n).toFixed(2)) : null
    };
  };
  let streak = "";
  if (results.length) {
    const latest = results[0].result;
    let count = 0;
    for (const item of results) { if (item.result !== latest) break; count++; }
    streak = latest + count;
  }
  const rate = (count, n) => n ? Number((count / n * 100).toFixed(1)) : null;
  return {
    sample_size: played, wins, draws, losses,
    archive_sample_size: results.filter(item => item.archived === true).length,
    source_count: new Set(results.map(item => item.source).filter(Boolean)).size,
    source_urls: [...new Set(results.map(item => item.source_url).filter(isHttpUrl))],
    half_time: {
      sample_size: halftimeRows.length,
      average_goals_for: halftimeRows.length ? Number((halftimeFor / halftimeRows.length).toFixed(2)) : null,
      average_goals_against: halftimeRows.length ? Number((halftimeAgainst / halftimeRows.length).toFixed(2)) : null,
      second_half_goals_for: halftimeRows.length ? Number((halftimeRows.reduce((sum, item) => sum + Number(item.goals_for) - Number(item.halftime_goals_for), 0) / halftimeRows.length).toFixed(2)) : null,
      second_half_goals_against: halftimeRows.length ? Number((halftimeRows.reduce((sum, item) => sum + Number(item.goals_against) - Number(item.halftime_goals_against), 0) / halftimeRows.length).toFixed(2)) : null
    },
    win_rate: rate(wins, played),
    points, points_per_match: played ? Number((points / played).toFixed(2)) : null,
    goals_for: goalsFor, goals_against: goalsAgainst,
    goal_difference: goalsFor - goalsAgainst,
    average_goals_for: played ? Number((goalsFor / played).toFixed(2)) : null,
    average_goals_against: played ? Number((goalsAgainst / played).toFixed(2)) : null,
    average_total_goals: played ? Number((totals.reduce((sum, value) => sum + value, 0) / played).toFixed(2)) : null,
    scoring_rate: rate(scored, played),
    clean_sheets: cleanSheets,
    clean_sheet_rate: rate(cleanSheets, played),
    both_teams_scored: bothScored,
    both_teams_scored_rate: rate(bothScored, played),
    over_1_5: totals.filter(value => value >= 2).length,
    over_1_5_rate: rate(totals.filter(value => value >= 2).length, played),
    over_2_5: totals.filter(value => value >= 3).length,
    over_2_5_rate: rate(totals.filter(value => value >= 3).length, played),
    over_3_5: totals.filter(value => value >= 4).length,
    over_3_5_rate: rate(totals.filter(value => value >= 4).length, played),
    under_2_5_rate: rate(totals.filter(value => value <= 2).length, played),
    unbeaten: wins + draws,
    last5: {
      sample_size: lastFive.length,
      form: lastFive.map(item => item.result).join(""),
      wins: lastFiveWins, draws: lastFiveDraws,
      losses: lastFive.length - lastFiveWins - lastFiveDraws,
      win_rate: rate(lastFiveWins, lastFive.length)
    },
    venue_split: { home: split("home"), away: split("away") },
    form: results.map(item => item.result).join(""),
    current_streak: streak
  };
}

function poisson(lambda, goals) {
  let p = Math.exp(-lambda);
  const values = [p];
  for (let i = 1; i <= goals; i++) { p *= lambda / i; values.push(p); }
  return values;
}
function blendedRate(venueRate, venueN, overallRate) {
  if (!Number.isFinite(overallRate)) return Number.isFinite(venueRate) ? venueRate : null;
  if (!Number.isFinite(venueRate) || !venueN) return overallRate;
  const weight = venueN / (venueN + 3);
  return venueRate * weight + overallRate * (1 - weight);
}
function recentAverage(results, field, count = 5) {
  const rows = results.slice(0, count);
  return rows.length ? rows.reduce((sum, row) => sum + Number(row[field] || 0), 0) / rows.length : null;
}
function buildPrediction(homeResults, awayResults) {
  const h = summarize(homeResults), a = summarize(awayResults);
  const enough = hasMinimumPredictionEvidence(homeResults, awayResults);
  if (!enough) return {
    status: "awaiting_evidence", model: "Expert Coupon Poisson v2",
    sample: { home: homeResults.length, away: awayResults.length, minimum_required_per_team: MIN_PREDICTION_MATCHES_PER_TEAM },
    confidence: "indisponible",
    message: "Projection en attente : au moins " + MIN_PREDICTION_MATCHES_PER_TEAM + " résultats distincts et vérifiés par équipe sont nécessaires."
  };
  const hs = h.venue_split.home, aa = a.venue_split.away;
  const blend = (venue, n, overall, recent) => {
    const venueBlend = blendedRate(venue, n, overall);
    if (!Number.isFinite(recent)) return venueBlend;
    return venueBlend * 0.7 + recent * 0.3;
  };
  const homeAttack = blend(hs.average_goals_for, hs.sample_size, h.average_goals_for, recentAverage(homeResults,"goals_for"));
  const awayDefence = blend(hs.average_goals_against, hs.sample_size, h.average_goals_against, recentAverage(homeResults,"goals_against"));
  const awayAttack = blend(aa.average_goals_for, aa.sample_size, a.average_goals_for, recentAverage(awayResults,"goals_for"));
  const homeDefence = blend(aa.average_goals_against, aa.sample_size, a.average_goals_against, recentAverage(awayResults,"goals_against"));
  const homeLambda = Math.max(0.15, Math.min(4.5, (homeAttack + awayDefence) / 2));
  const awayLambda = Math.max(0.15, Math.min(4.5, (awayAttack + homeDefence) / 2));
  const hp = poisson(homeLambda, 12), ap = poisson(awayLambda, 12);
  let homeWin = 0, draw = 0, awayWin = 0, over15 = 0, over25 = 0, over35 = 0;
  let under15 = 0, under25 = 0, under35 = 0, btts = 0, homeScores = 0, awayScores = 0;
  let homeOver15 = 0, awayOver15 = 0, homeClean = 0, awayClean = 0;
  const scores = [];
  for (let x = 0; x < hp.length; x++) for (let y = 0; y < ap.length; y++) {
    const p = hp[x] * ap[y], total = x + y;
    if (x > y) homeWin += p; else if (x === y) draw += p; else awayWin += p;
    if (total >= 2) over15 += p; else under15 += p;
    if (total >= 3) over25 += p; else under25 += p;
    if (total >= 4) over35 += p; else under35 += p;
    if (x > 0 && y > 0) btts += p;
    if (x > 0) homeScores += p;
    if (y > 0) awayScores += p;
    if (x >= 2) homeOver15 += p;
    if (y >= 2) awayOver15 += p;
    if (x === 0) homeClean += p;
    if (y === 0) awayClean += p;
    scores.push({score:x+"-"+y, probability:p});
  }
  scores.sort((a,b)=>b.probability-a.probability);
  const pct = n => Number((n * 100).toFixed(1));
  const expandedMarkets = buildFootballPredictionMarkets(homeLambda, awayLambda);
  const venueSamples = hs.sample_size + aa.sample_size;
  const confidence = homeResults.length >= 9 && awayResults.length >= 9 && venueSamples >= 7 ? "modérée" : (homeResults.length >= 3 && awayResults.length >= 3 ? "limitée" : "très faible");
  const outcomes = [{key:"home_win",name:"Victoire domicile",value:homeWin},{key:"draw",name:"Match nul",value:draw},{key:"away_win",name:"Victoire extérieur",value:awayWin}].sort((x,y)=>y.value-x.value);
  const recentHomePoints = h.last5.wins*3+h.last5.draws;
  const recentAwayPoints = a.last5.wins*3+a.last5.draws;
  return {
    status: "available", model: "Expert Coupon Poisson v2",
    generated_at: retrievedAt,
    sample: { home: homeResults.length, away: awayResults.length, home_at_home: hs.sample_size, away_away: aa.sample_size },
    expected_goals: { home: Number(homeLambda.toFixed(2)), away: Number(awayLambda.toFixed(2)), total: Number((homeLambda + awayLambda).toFixed(2)) },
    extended_markets: expandedMarkets.extended_markets,
    probabilities: { ...expandedMarkets.probabilities,
      home_win:pct(homeWin),draw:pct(draw),away_win:pct(awayWin),
      over_1_5:pct(over15),over_2_5:pct(over25),over_3_5:pct(over35),
      under_1_5:pct(under15),under_2_5:pct(under25),under_3_5:pct(under35),
      both_teams_score:pct(btts),home_to_score:pct(homeScores),away_to_score:pct(awayScores),
      home_over_1_5:pct(homeOver15),away_over_1_5:pct(awayOver15),
      home_clean_sheet:pct(homeClean),away_clean_sheet:pct(awayClean),
      home_or_draw:pct(homeWin+draw),draw_or_away:pct(draw+awayWin)
    },
    most_likely_score:scores[0].score,
    top_scores:scores.slice(0,3).map(x=>({score:x.score,probability:pct(x.probability)})),
    form_comparison:{
      home:{last5:h.last5.form,points_last5:recentHomePoints,points_per_match_last5:Number((recentHomePoints/Math.max(1,h.last5.sample_size)).toFixed(2)),goals_for_last5:Number(recentAverage(homeResults,"goals_for").toFixed(2)),goals_against_last5:Number(recentAverage(homeResults,"goals_against").toFixed(2)),overall_win_rate:h.win_rate,home_venue_win_rate:hs.win_rate},
      away:{last5:a.last5.form,points_last5:recentAwayPoints,points_per_match_last5:Number((recentAwayPoints/Math.max(1,a.last5.sample_size)).toFixed(2)),goals_for_last5:Number(recentAverage(awayResults,"goals_for").toFixed(2)),goals_against_last5:Number(recentAverage(awayResults,"goals_against").toFixed(2)),overall_win_rate:a.win_rate,away_venue_win_rate:aa.win_rate}
    },
    statistical_lean:{outcome:outcomes[0].key,probability:pct(outcomes[0].value),margin_vs_second:pct(outcomes[0].value-outcomes[1].value)},
    confidence,
    note:"Modèle Poisson enrichi : 10 résultats récents au maximum, pondération des 5 derniers et correction domicile/extérieur. Estimations indicatives non calibrées comme cotes réelles. Les compositions, blessures, suspensions, météo, tirs cadrés et corners ne sont pas intégrés."
  };
}

let enriched = 0;
for (const match of matches) {
  if (!selectedIds.has(String(match.id)) || match.sport !== "football") continue;
  const homeId = match.home_team_id ? String(match.home_team_id) : null;
  const awayId = match.away_team_id ? String(match.away_team_id) : null;
  const kickoff = Date.parse(match.date);
  const homeLiveResults = homeId ? (cache.get(homeId) || []) : [];
  const awayLiveResults = awayId ? (cache.get(awayId) || []) : [];
  const homeArchiveResults = archiveResultsFor(match.home, kickoff);
  const awayArchiveResults = archiveResultsFor(match.away, kickoff);
  const homeResults = mergeVerifiedResults(homeLiveResults, homeArchiveResults, kickoff);
  const awayResults = mergeVerifiedResults(awayLiveResults, awayArchiveResults, kickoff);
  match.recent_results = [
    { team: match.home, team_id: homeId, results: homeResults, summary: summarize(homeResults), source_retrieved_at: homeId ? (teamRetrievedAt.get(String(homeId)) || null) : null },
    { team: match.away, team_id: awayId, results: awayResults, summary: summarize(awayResults), source_retrieved_at: awayId ? (teamRetrievedAt.get(String(awayId)) || null) : null }
  ];
  // Head-to-head is descriptive evidence only: it is never used as a model input.
  const awayByEvent = new Map(awayResults.filter(row => row.event_id).map(row => [String(row.event_id), row]));
  const headToHead = homeResults.flatMap(homeRow => {
    const awayRow = awayByEvent.get(String(homeRow.event_id || ""));
    if (!awayRow || !homeRow.event_id ||
        normalize(homeRow.opponent) !== normalize(match.away) ||
        normalize(awayRow.opponent) !== normalize(match.home) ||
        Date.parse(homeRow.date) >= Date.parse(match.date) ||
        Date.parse(awayRow.date) !== Date.parse(homeRow.date) ||
        Number(homeRow.goals_for) !== Number(awayRow.goals_against) ||
        Number(homeRow.goals_against) !== Number(awayRow.goals_for)) return [];
    const homeScore = String(homeRow.venue || "").toLowerCase() === "home"
      ? Number(homeRow.goals_for) : Number(homeRow.goals_against);
    const awayScore = String(homeRow.venue || "").toLowerCase() === "home"
      ? Number(homeRow.goals_against) : Number(homeRow.goals_for);
    return [{
      event_id: String(homeRow.event_id), date: homeRow.date,
      competition: homeRow.competition || awayRow.competition || null,
      home: String(homeRow.venue || "").toLowerCase() === "home" ? match.home : match.away,
      away: String(homeRow.venue || "").toLowerCase() === "home" ? match.away : match.home,
      home_score: homeScore, away_score: awayScore,
      source: homeRow.source || "ESPN",
      source_url: homeRow.source_url || awayRow.source_url || null
    }];
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
  const h2hHomePerspective = headToHead.map(row => {
    const homeIsListedHome = normalize(row.home) === normalize(match.home);
    const gf = homeIsListedHome ? row.home_score : row.away_score;
    const ga = homeIsListedHome ? row.away_score : row.home_score;
    return { ...row, result_for_home_team: gf > ga ? "W" : gf < ga ? "L" : "D" };
  });
  match.head_to_head = {
    status: headToHead.length ? "available" : "not_found",
    sample_size: headToHead.length,
    home_team_record: {
      wins: h2hHomePerspective.filter(row => row.result_for_home_team === "W").length,
      draws: h2hHomePerspective.filter(row => row.result_for_home_team === "D").length,
      losses: h2hHomePerspective.filter(row => row.result_for_home_team === "L").length
    },
    matches: h2hHomePerspective,
    source: "ESPN team schedules",
    note: "Confrontations vérifiées par identifiant d'événement commun aux deux calendriers. Contexte descriptif uniquement : non utilisé pour calculer les probabilités."
  };
  const sourceTimes = [homeId && teamRetrievedAt.get(String(homeId)), awayId && teamRetrievedAt.get(String(awayId))]
    .filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const sourceRetrievedAt = sourceTimes.length ? new Date(Math.min(...sourceTimes)).toISOString() : retrievedAt;
  match.statistics = {
    scope: "10 derniers matchs terminés disponibles par équipe, toutes compétitions ESPN",
    home: summarize(homeResults),
    away: summarize(awayResults),
    comparison_status: homeResults.length >= 10 && awayResults.length >= 10 ? "recent_form_complete" : (homeResults.length && awayResults.length ? "partial_evidence" : "insufficient_sample"),
    source: "ESPN",
    source_url: (homeId && teamSlugById.get(String(homeId)))
      ? `${scheduleBase}/${teamSlugById.get(String(homeId))}/teams/${homeId}/schedule`
      : (awayId && teamSlugById.get(String(awayId)))
        ? `${scheduleBase}/${teamSlugById.get(String(awayId))}/teams/${awayId}/schedule` : null,
    verified_at: sourceRetrievedAt
  };
  match.analysis_evidence = {
    provider: "ESPN",
    retrieved_at: sourceRetrievedAt,
    source_retrieved_at: sourceRetrievedAt,
    processed_at: retrievedAt,
    home_schedule_url: homeId && teamSlugById.get(String(homeId))
      ? `${scheduleBase}/${teamSlugById.get(String(homeId))}/teams/${homeId}/schedule` : null,
    away_schedule_url: awayId && teamSlugById.get(String(awayId))
      ? `${scheduleBase}/${teamSlugById.get(String(awayId))}/teams/${awayId}/schedule` : null,
    errors: [homeId && !homeResults.length ? `Aucun résultat récent exploitable pour ${match.home}` : null,
      awayId && !awayResults.length ? `Aucun résultat récent exploitable pour ${match.away}` : null].filter(Boolean)
  };
  match.prediction = buildPrediction(homeResults, awayResults);
  match.analysis = {
    generated_at: retrievedAt,
    coverage: homeResults.length >= 10 && awayResults.length >= 10 ? "complete_recent_form" : "partial",
    comparison: {
      home_win_rate: summarize(homeResults).win_rate,
      away_win_rate: summarize(awayResults).win_rate,
      home_average_goals: summarize(homeResults).average_goals_for,
      away_average_goals: summarize(awayResults).average_goals_for,
      home_average_conceded: summarize(homeResults).average_goals_against,
      away_average_conceded: summarize(awayResults).average_goals_against,
      home_clean_sheets: summarize(homeResults).clean_sheets,
      away_clean_sheets: summarize(awayResults).clean_sheets
    },
    note: "Comparaison descriptive des 10 derniers résultats disponibles. Ce n'est pas une prédiction."
  };
  if (homeResults.length || awayResults.length) enriched++;
}


const basketballLeagueSlugs = new Map([
  ["NBA", "nba"],
  ["NCAA Men's Basketball", "mens-college-basketball"]
]);
const basketballWindowStart = Date.parse(retrievedAt);
const basketballWindowEnd = basketballWindowStart + 336 * 60 * 60 * 1000;
const basketballSelected = []; // Basketball analysis disabled: Expert Coupon is football-only.
const basketballTeams = new Map();
for (const match of basketballSelected) {
  const slug = basketballLeagueSlugs.get(match.competition);
  if (!slug) continue;
  for (const [teamId, teamName] of [
    [match.home_team_id, match.home],
    [match.away_team_id, match.away]
  ]) {
    if (teamId) basketballTeams.set(slug + "|" + String(teamId), {
      slug, team_id: String(teamId), team: teamName
    });
  }
}
const basketballCache = new Map();
const basketballTeamRetrievedAt = new Map();
// Même cache pour les calendriers basket : les résultats déjà vérifiés restent
// réutilisables tant que leur collecte ESPN est récente.
for (const match of matches) {
  const analysis = match.basketball_analysis;
  const slug = basketballLeagueSlugs.get(match.competition);
  if (match.sport !== "basketball" || !slug || !isRecentCollection(analysis?.evidence?.source_retrieved_at || analysis?.generated_at)) continue;
  for (const side of ["home", "away"]) {
    const teamId = match[side + "_team_id"];
    const rows = analysis?.[side]?.recent_results;
    const perTeamTimes = analysis?.evidence?.team_source_retrieved_at;
    const sourceStamp = perTeamTimes && Object.prototype.hasOwnProperty.call(perTeamTimes, side)
      ? perTeamTimes[side] : (analysis.evidence?.source_retrieved_at || analysis.generated_at);
    if (teamId && Array.isArray(rows) && isRecentCollection(sourceStamp)) {
      const key = slug + "|" + String(teamId);
      if (!basketballCache.has(key)) {
        basketballCache.set(key, rows);
        basketballTeamRetrievedAt.set(key, sourceStamp);
      }
    }
  }
}
const basketballErrors = [];
const basketballBase = "https://site.api.espn.com/apis/site/v2/sports/basketball";
function basketballScore(competitor) {
  let value = competitor?.score;
  if (value && typeof value === "object") value = value.displayValue ?? value.value;
  const number = Number(value);
  return value !== null && value !== undefined && value !== "" && Number.isFinite(number) ? number : null;
}
function parseBasketballSchedule(payload, teamId, teamName, slug) {
  const results = [];
  for (const event of Array.isArray(payload.events) ? payload.events : []) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const own = competitors.find(item => String(item.team?.id || item.id) === String(teamId));
    const opponent = competitors.find(item => item !== own);
    const ownScore = basketballScore(own);
    const opponentScore = basketballScore(opponent);
    const date = new Date(competition?.date || event.date || "");
    const state = competition?.status?.type?.state || event.status?.type?.state;
    const completed = state === "post" || competition?.status?.type?.completed === true;
    if (!own || !opponent || !completed || ownScore === null || opponentScore === null ||
        !Number.isFinite(date.getTime())) continue;
    results.push({
      event_id: String(event.id || ""),
      date: date.toISOString(),
      opponent: opponent.team?.displayName || opponent.team?.name || "Adversaire non communiqué",
      venue: own.homeAway || null,
      points_for: ownScore,
      points_against: opponentScore,
      total_points: ownScore + opponentScore,
      point_difference: ownScore - opponentScore,
      result: ownScore > opponentScore ? "W" : "L",
      source: "ESPN",
      source_url: `${basketballBase}/${slug}/teams/${teamId}/schedule`,
      verified_at: retrievedAt
    });
  }
  return results.filter(isValidBasketballResult).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
}
const basketballTeamEntries = [...basketballTeams.entries()];
const basketballTeamsNeedingRefresh = basketballTeamEntries.filter(([key]) => !basketballCache.has(key));
for (let offset = 0; offset < basketballTeamsNeedingRefresh.length; offset += 8) {
  const batch = basketballTeamsNeedingRefresh.slice(offset, offset + 8);
  await Promise.all(batch.map(async ([key, team]) => {
    try {
      const response = await fetch(`${basketballBase}/${team.slug}/teams/${encodeURIComponent(team.team_id)}/schedule`, {
        headers: { accept: "application/json", "user-agent": "ExpertCoupon-free-basketball-analysis/1.0" },
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      basketballCache.set(key, parseBasketballSchedule(payload, team.team_id, team.team, team.slug));
      basketballTeamRetrievedAt.set(key, retrievedAt);
    } catch (error) {
      basketballErrors.push({ team: team.team, team_id: team.team_id, league: team.slug, message: String(error) });
      basketballCache.set(key, []);
    }
  }));
}
function basketballHistoryFor(teamName, teamId, kickoff, leagueSlug) {
  const teamKey = normalize(teamName);
  return basketballHistoricalRows.filter(row => {
    // Team IDs are not sufficient provenance: require exact team and league path.
    const date = Date.parse(row.date || "");
    const verified = Date.parse(row.verified_at || "");
    const sameTeam = normalize(row.team) === teamKey &&
      isBasketballResultFromCompetition(row, leagueSlug, teamName);
    const pointsFor = Number(row.points_for ?? row.score_for);
    const pointsAgainst = Number(row.points_against ?? row.score_against);
    return sameTeam && Number.isFinite(date) && date < kickoff &&
      Number.isFinite(verified) && verified <= Date.now() &&
      Number.isFinite(pointsFor) && pointsFor >= 0 &&
      Number.isFinite(pointsAgainst) && pointsAgainst >= 0 &&
      ["W", "L"].includes(row.result) && isHttpUrl(row.source_url);
  }).map(row => {
    const pointsFor = Number(row.points_for ?? row.score_for);
    const pointsAgainst = Number(row.points_against ?? row.score_against);
    return {
      event_id: String(row.event_id || row.id || ""),
      date: new Date(row.date).toISOString(),
      competition: row.competition || null,
      opponent: row.opponent || "Adversaire non communiqué",
      venue: row.side || row.venue || null,
      points_for: pointsFor,
      points_against: pointsAgainst,
      total_points: pointsFor + pointsAgainst,
      point_difference: pointsFor - pointsAgainst,
      result: row.result,
      source: row.source || "Archive interne vérifiée",
      source_url: row.source_url,
      verified_at: row.verified_at,
      archived: true
    };
  });
}
function mergeBasketballResults(liveRows, historicalRows, kickoff) {
  const unique = new Map();
  for (const row of [...liveRows, ...historicalRows]) {
    const date = Date.parse(row.date || "");
    if (!Number.isFinite(date) || date >= kickoff || !isValidBasketballResult(row) ||
        !isHttpUrl(row.source_url) || !Date.parse(row.verified_at || "")) continue;
    const key = row.event_id ? String(row.event_id) :
      [date, normalize(row.opponent), row.points_for, row.points_against].join("|");
    if (!unique.has(key) || row.archived === true) unique.set(key, row);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
}
function summarizeBasketball(results, slug) {
  const sample = results.length;
  const wins = results.filter(item => item.result === "W").length;
  const losses = results.filter(item => item.result === "L").length;
  const pointsFor = results.reduce((sum, item) => sum + item.points_for, 0);
  const pointsAgainst = results.reduce((sum, item) => sum + item.points_against, 0);
  const totals = results.map(item => item.total_points);
  const lastFive = results.slice(0, 5);
  const lastFiveWins = lastFive.filter(item => item.result === "W").length;
  const split = side => {
    const rows = results.filter(item => item.venue === side);
    const n = rows.length;
    const pf = rows.reduce((sum, item) => sum + item.points_for, 0);
    const pa = rows.reduce((sum, item) => sum + item.points_against, 0);
    return {
      sample_size: n,
      wins: rows.filter(item => item.result === "W").length,
      losses: rows.filter(item => item.result === "L").length,
      average_points_for: n ? Number((pf / n).toFixed(1)) : null,
      average_points_against: n ? Number((pa / n).toFixed(1)) : null
    };
  };
  const thresholds = slug === "nba" ? [210, 220, 230, 240] : [120, 130, 140, 150];
  return {
    sample_size: sample,
    wins, losses,
    win_rate: sample ? Number((wins / sample * 100).toFixed(1)) : null,
    average_points_for: sample ? Number((pointsFor / sample).toFixed(1)) : null,
    average_points_against: sample ? Number((pointsAgainst / sample).toFixed(1)) : null,
    average_total_points: sample ? Number((totals.reduce((sum, value) => sum + value, 0) / sample).toFixed(1)) : null,
    average_point_difference: sample ? Number(((pointsFor - pointsAgainst) / sample).toFixed(1)) : null,
    last5: {
      sample_size: lastFive.length,
      form: lastFive.map(item => item.result).join(""),
      wins: lastFiveWins,
      losses: lastFive.length - lastFiveWins,
      win_rate: lastFive.length ? Number((lastFiveWins / lastFive.length * 100).toFixed(1)) : null
    },
    venue_split: { home: split("home"), away: split("away") },
    total_thresholds: thresholds.map(line => ({
      line,
      over_count: totals.filter(value => value > line).length,
      over_rate: sample ? Number((totals.filter(value => value > line).length / sample * 100).toFixed(1)) : null
    })),
    recent_results: results
  };
}
const blendedBasketballRate = (splitValue, splitCount, overallValue) =>
  splitCount >= 3 && Number.isFinite(splitValue)
    ? splitValue * 0.65 + overallValue * 0.35
    : overallValue;
let basketballEnriched = 0;
for (const match of basketballSelected) {
  const slug = basketballLeagueSlugs.get(match.competition);
  if (!slug) continue;
  const homeKey = match.home_team_id ? slug + "|" + String(match.home_team_id) : null;
  const awayKey = match.away_team_id ? slug + "|" + String(match.away_team_id) : null;
  const kickoff = Date.parse(match.date);
  const homeLive = homeKey ? (basketballCache.get(homeKey) || []) : [];
  const awayLive = awayKey ? (basketballCache.get(awayKey) || []) : [];
  const homeHistory = basketballHistoryFor(match.home, match.home_team_id, kickoff, slug);
  const awayHistory = basketballHistoryFor(match.away, match.away_team_id, kickoff, slug);
  const homeResults = mergeBasketballResults(homeLive, homeHistory, kickoff);
  const awayResults = mergeBasketballResults(awayLive, awayHistory, kickoff);
  const home = summarizeBasketball(homeResults, slug);
  const away = summarizeBasketball(awayResults, slug);
  const enough = homeResults.length >= 1 && awayResults.length >= 1;
  let projection = null;
  let confidence = "très faible";
  if (enough) {
    const homeAttack = blendedBasketballRate(home.venue_split.home.average_points_for, home.venue_split.home.sample_size, home.average_points_for);
    const homeDefence = blendedBasketballRate(home.venue_split.home.average_points_against, home.venue_split.home.sample_size, home.average_points_against);
    const awayAttack = blendedBasketballRate(away.venue_split.away.average_points_for, away.venue_split.away.sample_size, away.average_points_for);
    const awayDefence = blendedBasketballRate(away.venue_split.away.average_points_against, away.venue_split.away.sample_size, away.average_points_against);
    const homePoints = (homeAttack + awayDefence) / 2;
    const awayPoints = (awayAttack + homeDefence) / 2;
    const margin = homePoints - awayPoints;
    projection = {
      home_points: Number(homePoints.toFixed(1)),
      away_points: Number(awayPoints.toFixed(1)),
      total_points: Number((homePoints + awayPoints).toFixed(1)),
      home_margin: Number(margin.toFixed(1)),
      lean: Math.abs(margin) < 3 ? "match_serre" : margin > 0 ? "avantage_domicile" : "avantage_exterieur"
    };
    confidence = homeResults.length >= 8 && awayResults.length >= 8 &&
      home.venue_split.home.sample_size >= 3 && away.venue_split.away.sample_size >= 3
      ? "modérée" : (homeResults.length >= 3 && awayResults.length >= 3 ? "limitée" : "très faible");
  }
  const basketballMarkets = projection ? buildBasketballPredictionMarkets(homeResults, awayResults, projection.home_points, projection.away_points, match.competition) : null;
  const basketballSourceUrls = [...new Set([...homeResults, ...awayResults].map(item => item.source_url).filter(url => isHttpUrl(url)))];
  const basketballLatestResult = [...homeResults, ...awayResults]
    .map(item => Date.parse(item.date || ""))
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[0];
  const basketballSourceTimes = [homeKey && basketballTeamRetrievedAt.get(homeKey), awayKey && basketballTeamRetrievedAt.get(awayKey)]
    .filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const basketballSourceRetrievedAt = basketballSourceTimes.length
    ? new Date(Math.min(...basketballSourceTimes)).toISOString() : retrievedAt;
  match.basketball_analysis = {
    status: enough ? "available" : "insufficient_data",
    model: "Expert Coupon Basket v1",
    generated_at: retrievedAt,
    sample: {
      home: homeResults.length, away: awayResults.length,
      home_at_home: home.venue_split.home.sample_size,
      away_away: away.venue_split.away.sample_size
    },
    evidence: {
      home_recent_matches: homeResults.length,
      away_recent_matches: awayResults.length,
      home_confirmed_archive_sample: homeResults.filter(item => item.archived === true).length,
      away_confirmed_archive_sample: awayResults.filter(item => item.archived === true).length,
      archive_used: homeResults.some(item => item.archived === true) || awayResults.some(item => item.archived === true),
      source_urls: basketballSourceUrls,
      source_count: basketballSourceUrls.length,
      source_domain_count: new Set(basketballSourceUrls.map(url => new URL(url).hostname)).size,
      latest_result_date: basketballLatestResult ? new Date(basketballLatestResult).toISOString() : null,
      source_retrieved_at: basketballSourceRetrievedAt,
      team_source_retrieved_at: {
        home: homeKey ? (basketballTeamRetrievedAt.get(homeKey) || null) : null,
        away: awayKey ? (basketballTeamRetrievedAt.get(awayKey) || null) : null
      }
    },
    independence: {
      bookmaker_data_used: false,
      inputs: ["Résultats ESPN des dix derniers matchs terminés", "Points marqués et encaissés", "Séparation domicile/extérieur", "Taux de victoire et écarts de points"]
    },
    limitations: [
      "Les résultats historiques internes ne sont utilisés que s'ils sont datés, sourcés, vérifiés et antérieurs au coup d'envoi.",
      "Blessures, rotations, compositions, rythme de jeu et temps de repos non vérifiés.",
      "Projection indicative non calibrée sur un historique de backtests suffisant.",
      "Aucune cote ni donnée bookmaker n'entre dans le calcul."
    ],
    home, away, projection, confidence, markets: basketballMarkets,
    note: "Modèle basket distinct du football : résultats récents ESPN, points marqués/encaissés et correction domicile/extérieur. Projection indicative non calibrée ; blessures, rotations, rythme de jeu et temps de repos ne sont pas intégrés."
  };
  match.analysis_evidence = {
    ...(match.analysis_evidence || {}),
    basketball_provider: "ESPN",
    basketball_retrieved_at: basketballSourceRetrievedAt,
    basketball_processed_at: retrievedAt,
    basketball_home_schedule_url: homeKey ? `${basketballBase}/${slug}/teams/${match.home_team_id}/schedule` : null,
    basketball_away_schedule_url: awayKey ? `${basketballBase}/${slug}/teams/${match.away_team_id}/schedule` : null
  };
  if (homeResults.length || awayResults.length) basketballEnriched++;
}
const basketballAnalysisCollection = {
  provider: "ESPN public basketball team schedules",
  selected_matches: basketballSelected.length,
  enriched_matches: basketballEnriched,
  teams_requested: basketballTeams.size,
  team_schedule_errors: basketballErrors,
  retrieved_at: retrievedAt
};

// Purge legacy NBA/NCAA cross-contamination from every stored basketball dossier,
// not only the 72-hour priority subset. Incorrect historical samples must never remain
// visible as a valid analysis while waiting for a clean refresh.
let basketballAnalysesInvalidated = 0;
for (const match of matches) {
  if (match.sport !== "basketball" || !match.basketball_analysis) continue;
  const competition = match.competition || "";
  const invalidRows = ["home", "away"].reduce((total, side) => {
    const rows = match.basketball_analysis?.[side]?.recent_results;
    return total + (Array.isArray(rows)
      ? rows.filter(row => !isBasketballResultFromCompetition(row, competition)).length
      : 0);
  }, 0);
  if (!invalidRows) continue;
  const emptyTeam = () => ({
    sample_size: 0, wins: 0, losses: 0, win_rate: null,
    last5: { sample_size: 0, form: "", wins: 0, losses: 0, win_rate: null },
    average_points_for: null, average_points_against: null,
    average_total_points: null, average_margin: null,
    venue_split: {
      home: { sample_size: 0, average_points_for: null, average_points_against: null, win_rate: null },
      away: { sample_size: 0, average_points_for: null, average_points_against: null, win_rate: null }
    },
    recent_results: []
  });
  match.basketball_analysis = {
    ...match.basketball_analysis,
    status: "insufficient_data",
    sample: { home: 0, away: 0, home_at_home: 0, away_away: 0 },
    home: emptyTeam(),
    away: emptyTeam(),
    projection: null,
    confidence: "limitée",
    evidence: {
      ...(match.basketball_analysis.evidence || {}),
      cross_competition_rows_rejected: invalidRows,
      source_urls: [],
      source_count: 0,
      source_domain_count: 0
    },
    note: "Analyse suspendue : l'ancien historique mélangeait des calendriers NBA et NCAA. Une nouvelle collecte propre est nécessaire avant toute projection."
  };
  basketballAnalysesInvalidated++;
}

await fs.writeFile(matchesFile, JSON.stringify({
  ...input,
  matches,
  generated_at: retrievedAt,
  basketball_analysis_collection: basketballAnalysisCollection,
  analysis_collection: {
    provider: "ESPN public team schedules",
    selected_matches: selected.length,
    analysis_window_hours: 336,
    selection_policy: "Toutes les rencontres des 14 prochains jours, par ordre de coup d'envoi",
    archive_research_used: archiveResearchFresh,
    archive_research_generated_at: archiveResearchFresh ? archiveResearch.generated_at : null,
    verified_archive_team_profiles: archiveProfiles.size,
    enriched_matches: enriched,
    teams_requested: teamIds.size,
    team_schedule_errors: errors,
    retrieved_at: retrievedAt
  }
}, null, 2) + "\n");

console.log(`Priority analysis data: ${enriched}/${selected.length} football fixtures enriched; ${basketballEnriched}/${basketballSelected.length} basketball fixtures enriched; ${basketballAnalysesInvalidated} legacy basketball analyses invalidated; ${errors.length} football team schedule errors; ${basketballErrors.length} basketball team schedule errors.`);

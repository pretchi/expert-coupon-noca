import fs from "node:fs/promises";
import { readKnowledgeDatabase } from "./knowledge-store.mjs";
import { buildEventPredictionMarkets } from "./event-prediction-markets.mjs";

// Independent football simulator. Deliberately reads only verified sports results;
// bookmaker odds, bookmaker predictions and other agents' conclusions are not inputs.
const readJson = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, knowledge, archiveResearch, matchStatistics, calendarData] = await Promise.all([
  readJson("data/matches.json", { matches: [] }),
  readKnowledgeDatabase(),
  readJson("data/archive-research.json", { generated_at: null, coverage: {}, teams: {}, head_to_head: {} }),
  readJson("data/match-statistics.json", { fixtures: {} }),
  readJson("data/calendar.json", { matches: [], days: [] })
]);
const archiveResearchAge = Date.now() - Date.parse(archiveResearch.generated_at || "");
const archiveResearchFresh = Number.isFinite(archiveResearchAge) && archiveResearchAge >= 0 &&
  archiveResearchAge <= 36 * 60 * 60 * 1000 &&
  Number(archiveResearch.coverage?.verified_finished || 0) > 0;
const archiveMemory = archiveResearchFresh ? archiveResearch : {};
const archiveMemoryFresh = archiveResearchFresh;
const archiveMemoryLabel = "data/archive-research.json";
const archiveMemoryTeams = archiveMemoryFresh ? archiveMemory.teams || {} : {};
const archiveMemoryH2H = archiveMemoryFresh ? archiveMemory.head_to_head || {} : {};
const archiveConfirmedScores = Number(archiveMemory.coverage?.verified_finished || 0);
const now = new Date();
const nowIso = now.toISOString();
const detailHistoryVerifiedAt = matchesData.historical_results_enrichment?.generated_at || null;
const validHttpUrl = value => { try { const url = new URL(String(value || "")); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; } };
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const normalizeTeam = value => normalize(value)
  .replace(/^(?:fc|afc|cf|sc|sv|fk|ac|as|cd|rc)\s+/, "")
  .replace(/\s+(?:fc|f c|afc|cf|sc|sv|fk|ac|as|cd|rc)$/, "").trim();
const archiveProfiles = new Map();
for (const profile of Object.values(archiveMemoryTeams)
  .filter(profile => profile.sport === "football" || (Array.isArray(profile.sports) && profile.sports.includes("football")))) {
  const exact = normalize(profile.name), canonical = normalizeTeam(profile.name);
  if (exact) archiveProfiles.set(exact, profile);
  if (canonical && !archiveProfiles.has(canonical)) archiveProfiles.set(canonical, profile);
}
const archivedHeadToHead = archiveMemoryH2H;
const archivePairKey = (home, away) => `football|${[normalizeTeam(home), normalizeTeam(away)].sort().join("|")}`;
const archivedHeadToHeadByCanonical = new Map(Object.values(archivedHeadToHead)
  .map(pair => [archivePairKey(pair.teams?.[0], pair.teams?.[1]), pair]));
const getArchiveProfile = team => archiveProfiles.get(normalize(team)) || archiveProfiles.get(normalizeTeam(team));
const getArchivedHeadToHead = (home, away) => archivedHeadToHeadByCanonical.get(archivePairKey(home, away));
const hasArchivedHeadToHead = fixture => Boolean((getArchivedHeadToHead(fixture.home, fixture.away)?.matches || []).some(item => item.sport === "football"));
const validResult = item => (!item?.sport || item.sport === "football") && item.goals_for !== null && item.goals_for !== undefined && item.goals_against !== null && item.goals_against !== undefined &&
  Number.isFinite(Date.parse(item?.date || "")) &&
  Number.isFinite(Number(item?.goals_for)) && Number.isFinite(Number(item?.goals_against)) &&
  Number(item.goals_for) >= 0 && Number(item.goals_against) >= 0 &&
  typeof (item.source_url || item.url) === "string" && /^https?:\/\//i.test(item.source_url || item.url) &&
  Number.isFinite(Date.parse(item.verified_at || ""));
const recentFor = (fixture, team, kickoff) => {
  const section = (fixture.recent_results || []).find(row => normalizeTeam(row.team) === normalizeTeam(team));
  const detailSection = (fixture.historical_team_results || []).find(row => normalizeTeam(row.team) === normalizeTeam(team));
  const archived = (knowledge.teams?.[normalize(team)]?.last_results || []).filter(row => row.sport === "football")
    .map(row => ({ ...row, dataset: row.archived === true ? "confirmed_archive" : "knowledge_base" }));
  const archiveProfile = getArchiveProfile(team);
  const studied = (archiveProfile?.last_results || archiveProfile?.last_matches || [])
    .map(row => ({
      ...row,
      sport: row.sport || archiveProfile?.sport || archiveProfile?.sports?.[0] || "unknown",
      goals_for: row.goals_for ?? row.score_for,
      goals_against: row.goals_against ?? row.score_against,
      result: row.result || row.outcome,
      team: row.team || team,
      event_id: row.event_id || row.match_id,
      dataset: "confirmed_archive"
    }))
    .filter(row => row.sport === "football");
  const combined = [...(section?.results || []), ...(detailSection?.results || []), ...archived, ...studied]
    .map(row => ({ ...row, verified_at: row.verified_at || detailHistoryVerifiedAt }));
  const unique = new Map();
  for (const row of combined) {
    if (!validResult(row)) continue;
    const stamp = Date.parse(row.date);
    if (stamp >= kickoff || stamp < kickoff - 180 * 86_400_000) continue;
    const key = [row.event_id || row.id || "", row.date, normalize(row.team)].join("|");
    const previous = unique.get(key);
    // When an event exists in both recent feeds and the studied archive, keep the
    // archive-tagged verified record so archive usage is measurable and traceable.
    if (!previous || row.dataset === "confirmed_archive") unique.set(key, row);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
};
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const weightedMean = values => {
  if (!values.length) return null;
  let sum = 0, weights = 0;
  values.forEach((value, index) => { const weight = Math.pow(0.88, index); sum += value * weight; weights += weight; });
  return sum / weights;
};
const venueRate = (rows, field, venue, fallback) => {
  const selected = rows.filter(row => String(row.venue || "").toLowerCase() === venue);
  if (selected.length < 2 || !Number.isFinite(fallback)) return fallback;
  const venueMean = weightedMean(selected.map(row => Number(row[field])));
  if (!Number.isFinite(venueMean)) return fallback;
  // Shrink small venue-only samples toward the team's full recent form to limit overreaction.
  const venueWeight = selected.length / (selected.length + 4);
  return venueMean * venueWeight + fallback * (1 - venueWeight);
};
const poisson = (lambda, limit = 9) => {
  const values = [Math.exp(-lambda)];
  for (let i = 1; i <= limit; i++) values.push(values[i - 1] * lambda / i);
  const total = values.reduce((a, b) => a + b, 0);
  return values.map(value => value / total);
};
const round = value => Math.round(value * 1000) / 10;
const activeMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const fixtureById = new Map();
for (const fixture of Object.values(knowledge.fixtures || {})) {
  if (fixture?.id !== undefined && fixture?.id !== null) fixtureById.set(String(fixture.id), fixture);
}
for (const match of activeMatches) {
  if (match?.id === undefined || match?.id === null) continue;
  const id = String(match.id);
  fixtureById.set(id, { ...(fixtureById.get(id) || {}), ...match });
}
// Le calendrier public peut contenir des fixtures valides absentes des shards actifs
// ou de la base de connaissances. Les ajouter évite de perdre leurs statistiques
// déjà agrégées avant le passage du simulateur.
const calendarMatches = Array.isArray(calendarData.matches) ? calendarData.matches :
  (Array.isArray(calendarData.days) ? calendarData.days.flatMap(day => Array.isArray(day.matches) ? day.matches : []) : []);
for (const match of calendarMatches) {
  if (match?.id === undefined || match?.id === null) continue;
  const id = String(match.id);
  const previous = fixtureById.get(id) || {};
  fixtureById.set(id, {
    ...match, ...previous,
    id: match.id,
    date: match.date || previous.date,
    home: match.home || previous.home,
    away: match.away || previous.away,
    sport: match.sport || previous.sport,
    competition: match.competition || previous.competition,
    recent_results: Array.isArray(previous.recent_results) && previous.recent_results.length
      ? previous.recent_results : (match.recent_results || []),
    historical_team_results: Array.isArray(previous.historical_team_results) && previous.historical_team_results.length
      ? previous.historical_team_results : (match.historical_team_results || [])
  });
}
const candidates = [...fixtureById.values()]
  .filter(match => match.sport === "football" && match.home && match.away &&
    Number.isFinite(Date.parse(match.date)) && Date.parse(match.date) > now.getTime())
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
const uniqueFixtures = new Map();
for (const fixture of candidates) {
  const key = [normalize(fixture.home), normalize(fixture.away), new Date(fixture.date).toISOString().slice(0, 16)].join("|");
  const evidenceCount = (fixture.recent_results || []).reduce((sum, row) => sum + (row.results || []).length, 0);
  const previous = uniqueFixtures.get(key);
  const previousCount = previous ? (previous.recent_results || []).reduce((sum, row) => sum + (row.results || []).length, 0) : -1;
  if (!previous || evidenceCount > previousCount) uniqueFixtures.set(key, fixture);
}
candidates.splice(0, candidates.length, ...uniqueFixtures.values());
const predictions = [];
const coverage = { football_fixtures_considered: candidates.length, simulated: 0, insufficient_history: 0, partial_history: 0, insufficient_history_details: [],
  archive_research_used: archiveMemoryFresh,
  archive_memory_file: archiveMemoryLabel,
  archive_confirmed_score_records: archiveConfirmedScores, archive_research_generated_at: archiveMemoryFresh ? archiveMemory.generated_at : null,
  fixtures_with_archived_history: 0,
  fixtures_with_verified_head_to_head: candidates.filter(item => (item.head_to_head?.matches || []).length > 0 || hasArchivedHeadToHead(item)).length,
  markets_predicted: ["1X2", "double_chance", "draw_no_bet", "total_goals_0_5_to_5_5", "team_total_goals", "both_teams_to_score", "clean_sheet", "win_to_nil", "total_goals_bands", "winning_margin", "result_and_btts", "top_10_exact_scores"],
  markets_waiting_for_event_data: ["shots", "shots_on_target", "corners", "yellow_cards", "red_cards",
    "fouls", "throw_ins", "offsides", "goalkeeper_saves", "player_props"] };

for (const fixture of candidates) {
  const kickoff = Date.parse(fixture.date);
  const homeRows = recentFor(fixture, fixture.home, kickoff);
  const awayRows = recentFor(fixture, fixture.away, kickoff);
  const eventStatistics = matchStatistics.fixtures?.[String(fixture.id)] || null;
  const eventMarketResult = buildEventPredictionMarkets(eventStatistics?.home, eventStatistics?.away);
  if (homeRows.length === 0 || awayRows.length === 0) {
    coverage.insufficient_history++;
    (coverage.insufficient_history_details ||= []).push({
      match_id: String(fixture.id), home: fixture.home, away: fixture.away,
      home_verified_matches: homeRows.length, away_verified_matches: awayRows.length,
      missing_for: [homeRows.length === 0 ? "home_team_history" : null, awayRows.length === 0 ? "away_team_history" : null].filter(Boolean)
    });
    if (eventMarketResult.markets.length) {
      predictions.push({
        match_id:String(fixture.id),sport:"football",competition:fixture.competition||null,
        kickoff:fixture.date,home:fixture.home,away:fixture.away,generated_at:nowIso,
        agent:"independent-event-statistics-simulator-v1",
        model:"verified_event_statistics_poisson_v1",
        markets:{event_statistics:eventMarketResult.markets},
        event_market_coverage:{confidence:eventMarketResult.confidence,missing_metrics:eventMarketResult.missing_metrics,source_urls:eventMarketResult.source_urls,team_profiles:eventMarketResult.team_profiles,location_data:eventMarketResult.location_data},
        evidence:{home_recent_matches:homeRows.length,away_recent_matches:awayRows.length,
          home_event_sample:eventStatistics?.home?.sample_size||0,away_event_sample:eventStatistics?.away?.sample_size||0,
          event_statistics_generated_at:eventStatistics?.generated_at||null},
        confidence:"very_limited",diagnostic_status:"event_data_only",
        agent_opinion:{status:"partial_data",rationale:"Pronostics limités aux statistiques événementielles vérifiées; aucun pronostic 1N2 ou buts n'est calculé sans historique de scores."},
        limitations:["Historique de buts insuffisant pour calculer le résultat 1N2, les totaux de buts et les scores exacts.",
          "Les marchés événementiels sont exploratoires et leur confiance dépend du nombre de feuilles statistiques vérifiées."]
      });
      coverage.event_only_predictions = (coverage.event_only_predictions||0)+1;
    }
    continue;
  }
  if (homeRows.length < 3 || awayRows.length < 3) coverage.partial_history = (coverage.partial_history || 0) + 1;
  const homeArchived = homeRows.filter(row => row.dataset === "confirmed_archive" || row.archived === true).length;
  const awayArchived = awayRows.filter(row => row.dataset === "confirmed_archive" || row.archived === true).length;
  if (homeArchived || awayArchived) coverage.fixtures_with_archived_history++;
  const homeAttack = venueRate(homeRows, "goals_for", "home", weightedMean(homeRows.map(x => Number(x.goals_for))));
  const homeDefence = venueRate(homeRows, "goals_against", "home", weightedMean(homeRows.map(x => Number(x.goals_against))));
  const awayAttack = venueRate(awayRows, "goals_for", "away", weightedMean(awayRows.map(x => Number(x.goals_for))));
  const awayDefence = venueRate(awayRows, "goals_against", "away", weightedMean(awayRows.map(x => Number(x.goals_against))));
  const lambdaHome = Math.max(0.15, Math.min(4.5, (homeAttack + awayDefence) / 2));
  const lambdaAway = Math.max(0.15, Math.min(4.5, (awayAttack + homeDefence) / 2));
  const homeP = poisson(lambdaHome), awayP = poisson(lambdaAway);
  let homeWin = 0, draw = 0, awayWin = 0, over = { "0.5": 0, "1.5": 0, "2.5": 0, "3.5": 0, "4.5": 0, "5.5": 0 }, btts = 0;
  const homeTeamOver = { "0.5": 0, "1.5": 0, "2.5": 0 }, awayTeamOver = { "0.5": 0, "1.5": 0, "2.5": 0 };
  let homeCleanSheet = 0, awayCleanSheet = 0, homeWinToNil = 0, awayWinToNil = 0;
  const totalBands = { "0-1": 0, "2-3": 0, "4+": 0 };
  const marginBands = { "home_by_1": 0, "home_by_2+": 0, "draw": 0, "away_by_1": 0, "away_by_2+": 0 };
  const scores = [];
  for (let h = 0; h < homeP.length; h++) for (let a = 0; a < awayP.length; a++) {
    const probability = homeP[h] * awayP[a];
    if (h > a) homeWin += probability; else if (h === a) draw += probability; else awayWin += probability;
    const total = h + a;
    for (const line of Object.keys(over)) if (total > Number(line)) over[line] += probability;
    for (const line of Object.keys(homeTeamOver)) if (h > Number(line)) homeTeamOver[line] += probability;
    for (const line of Object.keys(awayTeamOver)) if (a > Number(line)) awayTeamOver[line] += probability;
    if (h > 0 && a > 0) btts += probability;
    if (a === 0) homeCleanSheet += probability;
    if (h === 0) awayCleanSheet += probability;
    if (h > a && a === 0) homeWinToNil += probability;
    if (a > h && h === 0) awayWinToNil += probability;
    if (total <= 1) totalBands["0-1"] += probability; else if (total <= 3) totalBands["2-3"] += probability; else totalBands["4+"] += probability;
    if (h > a) marginBands[h-a===1 ? "home_by_1" : "home_by_2+"] += probability;
    else if (a > h) marginBands[a-h===1 ? "away_by_1" : "away_by_2+"] += probability;
    else marginBands.draw += probability;
    scores.push({ score: h + "-" + a, probability });
  }
  scores.sort((a, b) => b.probability - a.probability);
  const outcomes = [{ selection: "1", probability: homeWin }, { selection: "X", probability: draw },
    { selection: "2", probability: awayWin }].sort((a, b) => b.probability - a.probability);
  const sourceUrls = [...new Set([...homeRows, ...awayRows].map(row => row.source_url || row.url))];
  const sample = Math.min(homeRows.length, awayRows.length);
  const sourceDomains = [...new Set(sourceUrls.map(url => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; } }).filter(Boolean))];
  const archivedH2H = getArchivedHeadToHead(fixture.home, fixture.away);
  const h2hMatches = (fixture.head_to_head?.matches?.length ? fixture.head_to_head.matches : archivedH2H?.matches || [])
    .filter(item => item.sport === "football" && Date.parse(item.date || "") < kickoff &&
      validHttpUrl(item.source_url) &&
      Number.isFinite(Date.parse(item.verified_at || ""))).slice(0, 5);
  predictions.push({
    match_id: String(fixture.id), sport: "football", competition: fixture.competition || null,
    kickoff: fixture.date, home: fixture.home, away: fixture.away,
    generated_at: nowIso, agent: "independent-match-simulator-v1",
    independence: { bookmaker_data_used: false, other_agent_predictions_used: false,
      inputs: ["recent_verified_team_results", "home_away_split", "recency_weighting", "small_sample_venue_shrinkage",
        ...(eventMarketResult.markets.length ? ["verified_recent_event_statistics_for_event_markets"] : [])],
      contextual_evidence_not_used_for_probabilities: ["verified_head_to_head"] },
    contextual_evidence: {
      head_to_head: {
        sample_size: h2hMatches.length,
        home_team_record: fixture.head_to_head?.home_team_record || null,
        matches: h2hMatches,
        status: h2hMatches.length ? "verified_archived_history" : (fixture.head_to_head?.status || "not_found"),
        influence_on_probabilities: false
      }
    },
    model: "recency_weighted_venue_shrunk_independent_poisson_goals_v2",
    expected_goals: { home: Math.round(lambdaHome * 100) / 100, away: Math.round(lambdaAway * 100) / 100 },
    markets: {
      result_1x2: outcomes.map(item => ({ ...item, probability_percent: round(item.probability) })),
      double_chance: [
        { selection: "1X", probability_percent: round(homeWin + draw) },
        { selection: "X2", probability_percent: round(draw + awayWin) },
        { selection: "12", probability_percent: round(homeWin + awayWin) }
      ],
      total_goals_over: Object.entries(over).map(([line, probability]) => ({
        line: Number(line), over_percent: round(probability), under_percent: round(1 - probability)
      })),
      both_teams_to_score: { yes_percent: round(btts), no_percent: round(1 - btts) },
      most_likely_scores: scores.slice(0, 10).map(item => ({ score: item.score, probability_percent: round(item.probability) })),
      team_total_goals: {
        home: Object.entries(homeTeamOver).map(([line, probability]) => ({ line: Number(line), over_percent: round(probability), under_percent: round(1-probability) })),
        away: Object.entries(awayTeamOver).map(([line, probability]) => ({ line: Number(line), over_percent: round(probability), under_percent: round(1-probability) }))
      },
      clean_sheet: { home_percent: round(homeCleanSheet), away_percent: round(awayCleanSheet) },
      win_to_nil: { home_percent: round(homeWinToNil), away_percent: round(awayWinToNil) },
      total_goals_bands: Object.entries(totalBands).map(([range, probability]) => ({ range, probability_percent: round(probability) })),
      winning_margin: Object.entries(marginBands).map(([margin, probability]) => ({ margin, probability_percent: round(probability) })),
      draw_no_bet: {
        home_percent: homeWin+awayWin > 0 ? round(homeWin/(homeWin+awayWin)) : null,
        away_percent: homeWin+awayWin > 0 ? round(awayWin/(homeWin+awayWin)) : null
      },
      result_and_btts: [
        { selection: "1+BTTS", probability_percent: round(scores.filter(x=>{const [h,a]=x.score.split("-").map(Number);return h>a&&h>0&&a>0;}).reduce((sum,x)=>sum+x.probability,0)) },
        { selection: "X+BTTS", probability_percent: round(scores.filter(x=>x.score.split("-").every(v=>Number(v)>0) && x.score.split("-")[0]===x.score.split("-")[1]).reduce((sum,x)=>sum+x.probability,0)) },
        { selection: "2+BTTS", probability_percent: round(scores.filter(x=>{const [h,a]=x.score.split("-").map(Number);return a>h&&h>0;}).reduce((sum,x)=>sum+x.probability,0)) }
      ],
      event_statistics: eventMarketResult.markets
    },
    statistical_profile: eventMarketResult.team_profiles,
    location_data: eventMarketResult.location_data,
    evidence: { home_recent_matches: homeRows.length, away_recent_matches: awayRows.length,
      minimum_sample: sample, source_urls: sourceUrls, source_count: sourceUrls.length, source_domain_count: sourceDomains.length,
      home_confirmed_archive_sample: homeArchived, away_confirmed_archive_sample: awayArchived,
      archive_research_generated_at: archiveResearchFresh ? archiveResearch.generated_at : null,
      latest_result_date: [...homeRows, ...awayRows].map(row => row.date).sort().at(-1) || null },
    confidence: sample >= 8 && sourceDomains.length >= 2 ? "moderate" :
      sample >= 3 && sourceDomains.length >= 1 ? "limited" : "very_limited",
    agent_opinion: {
      status: "published",
      most_likely_outcome: outcomes[0].selection,
      probability_percent: round(outcomes[0].probability),
      rationale: "Avis autonome du simulateur fondé sur le modèle de buts indépendant et les résultats vérifiés disponibles; niveau de confiance ajusté à l'échantillon."
    },
    diagnostic_status: sample < 3 ? "partial_data" : "calculated",
    evidence_quality: {
      home_sample: homeRows.length, away_sample: awayRows.length,
      weakest_team_sample: sample,
      label: sample < 3 ? "Échantillon très réduit : probabilités exploratoires à faible confiance." :
        sample < 5 ? "Échantillon limité : interprétation prudente." : "Échantillon exploitable, sous réserve des limites du modèle."
    },
    limitations: [
      "Probabilités exploratoires, non garanties et non encore validées par backtest walk-forward.",
      ...(sample < 3 ? ["Historique vérifié très réduit pour au moins une équipe : les probabilités sont affichées avec une confiance très faible."] : []),
      ...(eventMarketResult.markets.length
        ? ["Marchés événementiels exploratoires calculés à partir des statistiques ESPN, SportAPI.ai et SportScore vérifiées disponibles; chaque marché conserve son échantillon et ses sources."]
        : ["Aucun marché événementiel n'est estimé faute de statistiques vérifiées suffisantes."])
    ]
  });
  coverage.simulated++;
}
const eventCoverageMap = {
  totalShots:"shots", shotsOnTarget:"shots_on_target", wonCorners:"corners",
  yellowCards:"yellow_cards", redCards:"red_cards", foulsCommitted:"fouls",
  offsides:"offsides", saves:"goalkeeper_saves", totalTackles:"tackles",
  interceptions:"interceptions", blockedShots:"blocked_shots", totalPasses:"total_passes",
  accuratePasses:"completed_passes", totalCrosses:"crosses", accurateCrosses:"accurate_crosses",
  totalClearance:"clearances", effectiveTackles:"effective_tackles",
  totalLongBalls:"long_balls", accurateLongBalls:"accurate_long_balls",
  penaltyKickShots:"penalties", penaltyKickGoals:"penalty_goals",
  firstHalfGoals:"first_half_goals", secondHalfGoals:"second_half_goals"
};
const generatedEventKeys = new Set(predictions.flatMap(item => (item.markets?.event_statistics || []).map(market => market.key)));
coverage.fixtures_with_event_markets = predictions.filter(item => (item.markets?.event_statistics || []).length > 0).length;
coverage.event_markets_generated = predictions.reduce((sum,item) => sum + (item.markets?.event_statistics || []).length,0);
coverage.markets_predicted = [...new Set([...coverage.markets_predicted,...[...generatedEventKeys].map(key=>eventCoverageMap[key]||key)])];
coverage.markets_waiting_for_event_data = Object.entries(eventCoverageMap)
  .filter(([key]) => !generatedEventKeys.has(key)).map(([,label]) => label);
const output = {
  schema_version: 1, generated_at: nowIso, agent: "independent-match-simulator-v1",
  policy: ["Décider à partir des seules données sportives datées et vérifiables.",
    "Ne jamais lire ni utiliser cotes, marchés, promotions ou pronostics de bookmakers.",
    "Les avis des autres agents peuvent être débattus séparément mais ne sont pas des variables du modèle.",
    "Ne pas inventer les marchés statistiques absents des données.",
    "N'utiliser que les résultats antérieurs à l'heure du coup d'envoi pour chaque simulation."],
  coverage, predictions,
  learning_status: { outcome_tracking: "pending_integration", walk_forward_backtest: "not_yet_available",
    automatic_weight_updates: false, note: "Aucune adaptation automatique avant la mise en place d'une évaluation historique vérifiable." }
};
await fs.writeFile("data/simulation-lab.json", JSON.stringify(output, null, 2) + "\n");
console.log("Independent simulator:", coverage.simulated, "fixtures simulated;", coverage.insufficient_history,
  "without enough history; bookmaker inputs: 0.");

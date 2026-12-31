import fs from "node:fs/promises";
import { isBasketballResultFromCompetition } from "./basketball-validation.mjs";
import { buildBasketballPredictionMarkets } from "./basketball-prediction-markets.mjs";

const read = async (path, fallback) => {
  try { return JSON.parse(await fs.readFile(path, "utf8")); }
  catch { return fallback; }
};
const [matchesData, calendarData] = await Promise.all([
  read("data/matches.json", { matches: [] }),
  read("data/calendar.json", { matches: [], days: [] })
]);
const knowledge = await read("data/match-knowledge.json", { sport_history: {} });
const matchStatistics = await read("data/match-statistics.json", { fixtures: {} });
const history = knowledge.sport_history?.basketball || { teams: {}, results: {} };
const teams = history.teams || {};
const now = new Date();
const nowMs = now.getTime();
const maxHistoryMs = 180 * 24 * 60 * 60 * 1000;
const generatedAt = now.toISOString();
const normalize = value => String(value || "").normalize("NFKD").toLowerCase()
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const validUrl = value => {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
};
const validResult = (row, kickoff) => {
  const date = Date.parse(row?.date || "");
  const verified = Date.parse(row?.verified_at || "");
  return row?.sport === "basketball" && Number.isFinite(date) && date < kickoff &&
    date >= kickoff - maxHistoryMs && Number.isFinite(verified) && verified <= nowMs &&
    validUrl(row.source_url) && Number.isFinite(Number(row.points_for)) &&
    Number.isFinite(Number(row.points_against)) && Number(row.points_for) >= 0 &&
    Number(row.points_against) >= 0 && ["W", "L"].includes(row.result);
};
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const blend = (venueValue, venueCount, overallValue) =>
  venueCount >= 3 && venueValue !== null && overallValue !== null
    ? venueValue * 0.65 + overallValue * 0.35
    : overallValue;
function summarize(rows) {
  const wins = rows.filter(row => row.result === "W").length;
  const losses = rows.filter(row => row.result === "L").length;
  const pointsFor = rows.map(row => Number(row.points_for));
  const pointsAgainst = rows.map(row => Number(row.points_against));
  const totals = rows.map(row => Number(row.points_for) + Number(row.points_against));
  const venueRows = side => rows.filter(row => row.side === side);
  const venueSummary = side => {
    const selected = venueRows(side);
    return {
      sample_size: selected.length,
      average_points_for: mean(selected.map(row => Number(row.points_for))),
      average_points_against: mean(selected.map(row => Number(row.points_against))),
      win_rate: selected.length ? selected.filter(row => row.result === "W").length / selected.length : null
    };
  };
  const last5 = rows.slice(0, 5);
  const last5Wins = last5.filter(row => row.result === "W").length;
  const last5Losses = last5.filter(row => row.result === "L").length;
  return {
    sample_size: rows.length, wins, losses,
    win_rate: rows.length ? wins / rows.length : null,
    last5: {
      sample_size: last5.length,
      form: last5.map(row => row.result).join(""),
      wins: last5Wins,
      losses: last5Losses,
      win_rate: last5.length ? last5Wins / last5.length : null,
      average_points_for: mean(last5.map(row => Number(row.points_for))),
      average_points_against: mean(last5.map(row => Number(row.points_against)))
    },
    average_points_for: mean(pointsFor),
    average_points_against: mean(pointsAgainst),
    average_total_points: mean(totals),
    average_margin: mean(rows.map(row => Number(row.points_for) - Number(row.points_against))),
    venue_split: { home: venueSummary("home"), away: venueSummary("away") },
    total_thresholds: [160, 180, 200, 220, 240].map(threshold => ({
      threshold,
      over_rate: rows.length ? totals.filter(total => total > threshold).length / rows.length : null,
      sample_size: rows.length
    })),
    recent_results: rows.slice(0, 10).map(row => ({
      date: row.date, opponent: row.opponent, venue: row.side,
      points_for: row.points_for, points_against: row.points_against,
      result: row.result, source: row.source, source_url: row.source_url,
      verified_at: row.verified_at
    }))
  };
}
const activeMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
const calendarMatches = Array.isArray(calendarData.matches) ? calendarData.matches :
  (Array.isArray(calendarData.days) ? calendarData.days.flatMap(day => Array.isArray(day.matches) ? day.matches : []) : []);
// Réunir les deux calendriers : certaines rencontres valides sont déjà publiées
// dans calendar.json alors qu'elles ne figurent pas encore dans matches.json.
const matchById = new Map();
for (const match of [...activeMatches, ...calendarMatches]) {
  if (match?.id == null) continue;
  const id = String(match.id);
  const previous = matchById.get(id) || {};
  matchById.set(id, { ...match, ...previous,
    id: match.id,
    date: previous.date || match.date,
    home: previous.home || match.home,
    away: previous.away || match.away,
    sport: previous.sport || match.sport,
    competition: previous.competition || match.competition,
    status: previous.status || match.status
  });
}
const matches = [...matchById.values()];
const fixtures = matches.filter(match => match.sport === "basketball" &&
  String(match.status || "").toLowerCase() !== "finished" &&
  Number.isFinite(Date.parse(match.date)) && Date.parse(match.date) > nowMs)
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
const detailResultsFor = (match, team) => {
  const section = (match.historical_team_results || []).find(item => normalize(item.team) === normalize(team));
  return (section?.results || []).map(row => ({
    ...row, sport: "basketball", team,
    verified_at: row.verified_at || matchesData.historical_results_enrichment?.generated_at || null,
    points_for: row.points_for ?? row.goals_for ?? row.score_for,
    points_against: row.points_against ?? row.goals_against ?? row.score_against,
    side: row.side || row.venue || null,
    competition: row.competition || match.competition || null
  })).filter(row => normalize(row.competition) === normalize(match.competition));
};
const mergeRecent = (profileRows, detailRows, competition, kickoff) => {
  const unique = new Map();
  const valid = [
    ...(profileRows || []).filter(row => validResult(row, kickoff) && isBasketballResultFromCompetition(row, competition)),
    ...(detailRows || []).filter(row => validResult(row, kickoff))
  ];
  for (const row of valid) {
    const key = [row.event_id || row.id || "", row.date, normalize(row.opponent)].join("|");
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10);
};
const predictions = [];
for (const match of fixtures) {
  const kickoff = Date.parse(match.date);
  const leagueSlug = match.competition === "NBA" ? "nba"
    : match.competition === "NCAA Men's Basketball" ? "mens-college-basketball" : null;
  const homeProfile = leagueSlug ? teams[`${leagueSlug}|${normalize(match.home)}`] : null;
  const awayProfile = leagueSlug ? teams[`${leagueSlug}|${normalize(match.away)}`] : null;
  const homeRows = mergeRecent(homeProfile?.last_results, detailResultsFor(match, match.home), match.competition, kickoff);
  const awayRows = mergeRecent(awayProfile?.last_results, detailResultsFor(match, match.away), match.competition, kickoff);
  const home = summarize(homeRows);
  const away = summarize(awayRows);
  const homeVenue = home.venue_split.home;
  const awayVenue = away.venue_split.away;
  const enough = homeRows.length >= 1 && awayRows.length >= 1;
  let projection = null;
  let confidence = "limitée";
  let status = "insufficient_history";
  if (enough) {
    const homeAttack = blend(homeVenue.average_points_for, homeVenue.sample_size, home.average_points_for);
    const homeDefence = blend(homeVenue.average_points_against, homeVenue.sample_size, home.average_points_against);
    const awayAttack = blend(awayVenue.average_points_for, awayVenue.sample_size, away.average_points_for);
    const awayDefence = blend(awayVenue.average_points_against, awayVenue.sample_size, away.average_points_against);
    const homePoints = (homeAttack + awayDefence) / 2;
    const awayPoints = (awayAttack + homeDefence) / 2;
    const margin = homePoints - awayPoints;
    projection = {
      home_points: Number(homePoints.toFixed(1)),
      away_points: Number(awayPoints.toFixed(1)),
      total_points: Number((homePoints + awayPoints).toFixed(1)),
      home_margin: Number(margin.toFixed(1)),
      lean: Math.abs(margin) < 3 ? "match_serre" : margin > 0 ? "avantage_domicile" : "avantage_exterieur",
      method: "moyenne attaque/défense avec pondération domicile/extérieur (65 % venue, 35 % global si échantillon venue ≥ 3)"
    };
    confidence = homeRows.length >= 8 && awayRows.length >= 8 &&
      homeVenue.sample_size >= 3 && awayVenue.sample_size >= 3 ? "modérée" :
      homeRows.length >= 5 && awayRows.length >= 5 ? "limitée" : "très limitée";
    status = "available";
  }
  const baseMarkets = projection ? buildBasketballPredictionMarkets(homeRows, awayRows, projection.home_points, projection.away_points, match.competition) : {};
  const eventStatistics = matchStatistics.fixtures?.[String(match.id)] || null;
  const eventMarkets = eventStatistics?.event_prediction_markets?.markets || [];
  const markets = projection || eventMarkets.length ? {...baseMarkets,event_statistics:eventMarkets} : null;
  if (!projection && eventMarkets.length) {
    status = "event_data_only";
    confidence = eventStatistics.event_prediction_markets.confidence === "moderate" ? "modérée" :
      eventStatistics.event_prediction_markets.confidence === "limited" ? "limitée" : "très limitée";
  }
  const usedRows = [...homeRows, ...awayRows];
  const detailHistoryRows = usedRows.filter(row => row.sport === "basketball" && !isBasketballResultFromCompetition(row, match.competition));
  const sourceUrls = [...new Set(usedRows.map(row => row.source_url).filter(validUrl))];
  const dates = usedRows.map(row => Date.parse(row.date)).filter(Number.isFinite);
  predictions.push({
    match_id: String(match.id), sport: "basketball", status,
    home: match.home, away: match.away, date: match.date,
    competition: match.competition || null,
    model: "Expert Coupon Basketball Simulator v1",
    generated_at: generatedAt,
    sample: {
      home: homeRows.length, away: awayRows.length,
      home_at_home: homeVenue.sample_size, away_away: awayVenue.sample_size
    },
    home_team_id: match.home_team_id || null, away_team_id: match.away_team_id || null,
    home, away, projection, confidence, markets,
    agent_opinion: projection ? {
      status: "published",
      likely_direction: projection.lean,
      expected_margin: projection.home_margin,
      rationale: "Avis autonome du simulateur, fondé sur les résultats vérifiés disponibles; confiance adaptée à la taille réelle de l'échantillon."
    } : eventMarkets.length ? {
      status: "partial_data",
      rationale: "Pronostics de statistiques basket calculés à partir des moyennes ESPN vérifiées; l'historique des scores ne permet pas encore une projection du vainqueur."
    } : {
      status: "waiting_for_evidence",
      rationale: "Le simulateur ne dispose pas encore d'au moins un résultat vérifié pour chacune des deux équipes."
    },
    evidence: {
      home_recent_matches: homeRows.length, away_recent_matches: awayRows.length,
      home_confirmed_archive_sample: detailResultsFor(match, match.home).filter(row => validResult(row, kickoff)).length,
      away_confirmed_archive_sample: detailResultsFor(match, match.away).filter(row => validResult(row, kickoff)).length,
      archive_used: detailHistoryRows.length > 0, source_urls: sourceUrls,
      source_count: sourceUrls.length,
      source_domain_count: new Set(sourceUrls.map(url => new URL(url).hostname)).size,
      latest_result_date: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
      data_source: detailHistoryRows.length ? "Historiques vérifiés des fiches et résultats ESPN" : "Historique interne des résultats ESPN",
      historical_window_days: 180,
      event_statistics_sample_home: eventStatistics?.home?.sample_size || 0,
      event_statistics_sample_away: eventStatistics?.away?.sample_size || 0,
      event_statistics_source_urls: eventStatistics?.event_prediction_markets?.source_urls || []
    },
    independence: {
      bookmaker_data_used: false,
      inputs: ["Résultats terminés ESPN conservés dans la banque interne", "Points marqués et encaissés", "Forme récente", "Séparation domicile/extérieur",
        ...(eventMarkets.length ? ["Statistiques événementielles ESPN vérifiées"] : [])]
    },
    limitations: [
      "Modèle indicatif non calibré par backtest suffisant.",
      "Blessures, rotations, compositions, rythme, fatigue et temps de repos non intégrés.",
      "Aucune cote ni donnée bookmaker n'entre dans le calcul.",
      "L'historique utilisé est celui du club et ne doit pas être remplacé par des résultats de sélections nationales.",
      ...(eventMarkets.length ? ["Les marchés de rebonds, passes décisives, interceptions, contres, pertes de balle, points dans la raquette et fautes sont exploratoires; confiance liée à l'échantillon."] : [])
    ],
    note: status === "available"
      ? "Projection indépendante basée sur les résultats ESPN vérifiés enregistrés dans la banque interne."
      : status === "event_data_only"
        ? "Pronostics statistiques événementiels disponibles; projection du vainqueur et des points en attente d'un historique de scores suffisant."
        : "Projection exploratoire publiée dès un résultat vérifié par équipe; si une équipe n'a aucun résultat exploitable, avis en attente de preuves."
  });
}
const available = predictions.filter(item => item.status === "available");
const output = {
  schema_version: 1,
  generated_at: generatedAt,
  model: "Expert Coupon Basketball Simulator v1",
  policy: "No bookmaker inputs; only verified completed ESPN team results stored in the internal basketball history.",
  coverage: {
    fixtures_considered: fixtures.length,
    simulated: available.length,
    insufficient_history: predictions.filter(item => item.status === "insufficient_history").length,
    event_only_predictions: predictions.filter(item => item.status === "event_data_only").length,
    fixtures_with_event_markets: predictions.filter(item => (item.markets?.event_statistics || []).length > 0).length,
    event_markets_generated: predictions.reduce((sum,item) => sum + (item.markets?.event_statistics || []).length,0),
    fixtures_with_detail_history: predictions.filter(item => item.evidence.archive_used).length,
    teams_profiled: Object.keys(teams).length,
    verified_historical_results: Object.keys(history.results || {}).length,
    source_domains: new Set(available.flatMap(item => item.evidence.source_urls).map(url => new URL(url).hostname)).size
  },
  predictions
};
await fs.writeFile("data/basketball-simulation-lab.json", JSON.stringify(output, null, 2) + "\n");
console.log("Basketball simulation lab updated:", JSON.stringify(output.coverage));
